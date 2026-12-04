"""Student accounts read from the database and run through finance.allocation.allocate.

Three readers, one allocation:
  - `accounts_for(student_ids)`: every listed student's account in a fixed number of
    queries (no N+1), for list views (payments list, /api/school/fees/).
  - `fee_rows(account)`: the old FeeRecord shape (one row per invoiced term) for the
    student portal's Fees page.
  - `statement(student)`: the full statement a parent asks for: what was billed, what
    each payment paid off, what is still owed or held as credit, and a dated ledger whose
    running balance reconciles line by line with the totals.

Invoice totals come from `Invoice.objects.with_totals()` (a DB aggregate over the lines)
everywhere, so there is one definition of "total" feeding the allocation.
"""
from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal

from django.db.models import Max, Prefetch
from django.utils import timezone
from rest_framework import serializers

from school.models import Term

from .allocation import ZERO, Allocation, Bill, Money, allocate
from .models import CENTS, Invoice, InvoiceLine, Payment, PaymentMethod, grade_label


def money(value: Decimal) -> str:
    """Money for the API: a string with exactly two decimals ("18500.00")."""
    return str(value.quantize(CENTS))


_DATETIME = serializers.DateTimeField()


def stamp(value):
    """A datetime exactly as every DRF serializer in this API renders it (school time zone)."""
    return None if value is None else _DATETIME.to_representation(value)


def term_label(term) -> str:
    return str(term)


def invoice_order(term_start, issued_at, pk) -> tuple:
    """Oldest debt first: by the term's start date, then when the invoice was issued, then id."""
    return (term_start, issued_at, pk)


def payment_order(paid_on, pk) -> tuple:
    return (paid_on, pk)


@dataclass
class Account:
    student_id: int
    invoices: list  # dicts: id, number, term_id, issued_at, voided, total, last_change
    payments: list  # dicts: id, receipt_number, amount, paid_on, voided, created_at, voided_at, applies_to_id
    allocation: Allocation

    @property
    def invoice_by_id(self) -> dict:
        return {i["id"]: i for i in self.invoices}

    @property
    def last_change(self):
        """The latest event on the account: any of them can move any term's figures."""
        stamps = [i["last_change"] for i in self.invoices]
        stamps += [p["created_at"] for p in self.payments] + [p["voided_at"] for p in self.payments if p["voided_at"]]
        return max(stamps) if stamps else None


def accounts_for(student_ids) -> dict:
    """{student_id: Account} for every id given (students with no rows get an empty account).

    Three queries in total, however many students: invoices with DB-aggregated totals,
    payments, and the terms they belong to.
    """
    ids = sorted(set(student_ids))
    invoices = list(
        Invoice.objects.filter(student_id__in=ids).with_totals()
        .annotate(last_line=Max("lines__created_at"))
        .values("id", "student_id", "number", "term_id", "issued_at", "voided_at", "computed_total", "last_line")
        .order_by()
    )
    payments = list(
        Payment.objects.filter(student_id__in=ids)
        .values("id", "student_id", "receipt_number", "amount", "paid_on", "voided_at", "created_at", "applies_to_id")
        .order_by()
    )
    terms = Term.objects.in_bulk({i["term_id"] for i in invoices})

    by_student_inv, by_student_pay = defaultdict(list), defaultdict(list)
    for i in invoices:
        stamps = [s for s in (i["issued_at"], i["voided_at"], i["last_line"]) if s]
        by_student_inv[i["student_id"]].append({
            "id": i["id"], "number": i["number"], "term": terms[i["term_id"]], "term_id": i["term_id"],
            "issued_at": i["issued_at"], "voided": i["voided_at"] is not None, "total": i["computed_total"],
            "last_change": max(stamps),
        })
    for p in payments:
        by_student_pay[p["student_id"]].append({**p, "voided": p["voided_at"] is not None})

    return {sid: _account(sid, by_student_inv[sid], by_student_pay[sid]) for sid in ids}


def _account(student_id, invoices, payments) -> Account:
    bills = [Bill(id=i["id"], total=i["total"], voided=i["voided"],
                  order=invoice_order(i["term"].start_date, i["issued_at"], i["id"])) for i in invoices]
    moneys = [Money(id=p["id"], amount=p["amount"], voided=p["voided"], applies_to=p["applies_to_id"],
                    order=payment_order(p["paid_on"], p["id"])) for p in payments]
    return Account(student_id=student_id, invoices=invoices, payments=payments, allocation=allocate(bills, moneys))


def account_for(student_id) -> Account:
    return accounts_for([student_id])[student_id]


def payment_allocation(account: Account, payment_id) -> dict:
    """What one payment paid off, as the API shows it."""
    result = account.allocation.payments[payment_id]
    by_id = account.invoice_by_id
    return {
        "applied": [
            {"invoice": inv_id, "invoice_number": by_id[inv_id]["number"],
             "term": {"id": by_id[inv_id]["term_id"], "label": term_label(by_id[inv_id]["term"])},
             "amount": money(amount)}
            for inv_id, amount in result.applied
        ],
        "credit": money(result.credit),
    }


# ---------------------------------------------------------------------------
# /api/school/fees/: the FeeRecord shape, served from finance
# ---------------------------------------------------------------------------


def fee_rows(account: Account) -> list:
    """One row per term with a non-void invoice, newest term first (FeeRecord's order).

    amount_due is the invoice total, amount_paid what the allocation applied to it. The old
    FeeRecord showed an overpayment as a negative balance on a term, and this shape has no
    credit field, so any credit is added to the most recent term's amount_paid. The row
    balances then always add up to the account balance, and a student who has paid ahead
    still sees it.
    """
    alloc = account.allocation
    open_invoices = sorted((i for i in account.invoices if not i["voided"]),
                           key=lambda i: invoice_order(i["term"].start_date, i["issued_at"], i["id"]))
    if not open_invoices:
        return []
    updated = account.last_change
    rows = []
    for i in open_invoices:
        paid = alloc.invoices[i["id"]].paid
        if i is open_invoices[-1]:
            paid += alloc.credit
        rows.append({
            "id": i["id"],
            "student": account.student_id,
            "term": i["term_id"],
            "term_label": term_label(i["term"]),
            "amount_due": money(i["total"]),
            "amount_paid": money(paid),
            "balance": money(i["total"] - paid),
            "updated_at": stamp(updated),
        })
    # FeeRecord's ordering: ("-term__year", "-term__name"). One open invoice per term, so no ties.
    terms = {i["id"]: i["term"] for i in open_invoices}
    rows.sort(key=lambda r: (terms[r["id"]].year, terms[r["id"]].name), reverse=True)
    return rows


# ---------------------------------------------------------------------------
# Statements
# ---------------------------------------------------------------------------


def _student_block(student) -> dict:
    cls = getattr(getattr(student, "student_profile", None), "school_class", None)
    return {
        "id": student.pk,
        "name": student.get_full_name() or student.username,
        "username": student.username,
        "class": None if cls is None else {
            "id": cls.pk, "name": cls.name, "grade": cls.grade, "grade_label": grade_label(cls.grade), "year": cls.year,
        },
    }


def _term_block(term) -> dict:
    return {"id": term.pk, "label": term_label(term), "year": term.year, "start_date": term.start_date}


METHOD_LABELS = dict(PaymentMethod.choices)
_RANK = {"invoice": 0, "adjustment": 1, "payment": 2}


def statement(student, *, for_student=False) -> dict:
    """The student's whole account. Same shape for the bursar, the admin and the student.

    `for_student=True` (GET me/statement/) blanks every `void_reason`: a void entry still
    shows as void, but the bursar's free-text reason ("wrong child: belongs to Ben") can name
    another child, so it never reaches a student. Who voided is never on a statement.
    """
    invoices = list(
        Invoice.objects.filter(student=student).with_totals().select_related("term")
        .prefetch_related(Prefetch("lines", queryset=InvoiceLine.objects.order_by("id")))
        .order_by()
    )
    payments = list(Payment.objects.filter(student=student).order_by())
    inv_dicts = [{"id": i.pk, "number": i.number, "term": i.term, "term_id": i.term_id, "issued_at": i.issued_at,
                  "voided": i.is_void, "total": i.computed_total, "last_change": i.issued_at} for i in invoices]
    pay_dicts = [{"id": p.pk, "receipt_number": p.receipt_number, "amount": p.amount, "paid_on": p.paid_on,
                  "voided": p.is_void, "created_at": p.created_at, "voided_at": p.voided_at,
                  "applies_to_id": p.applies_to_id} for p in payments]
    account = _account(student.pk, inv_dicts, pay_dicts)
    alloc = account.allocation
    receipt_of = {p.pk: p.receipt_number for p in payments}

    # Terms, oldest first, each with its invoices (void ones listed, never counted).
    by_term = defaultdict(list)
    for inv in invoices:
        by_term[inv.term_id].append(inv)
    terms = []
    for term_id in sorted(by_term, key=lambda t: (by_term[t][0].term.start_date, t)):
        term = by_term[term_id][0].term
        rows = sorted(by_term[term_id], key=lambda i: (i.issued_at, i.pk))
        billed = sum((i.computed_total for i in rows if not i.is_void), ZERO)
        paid = sum((alloc.invoices[i.pk].paid for i in rows if not i.is_void), ZERO)
        terms.append({
            "term": _term_block(term),
            "billed": money(billed), "paid": money(paid), "balance": money(billed - paid),
            "invoices": [_invoice_block(i, alloc, receipt_of) for i in rows],
        })

    by_number = {i.pk: i for i in invoices}
    pay_blocks = []
    for p in sorted(payments, key=lambda p: payment_order(p.paid_on, p.pk)):
        r = alloc.payments[p.pk]
        pay_blocks.append({
            "id": p.pk, "receipt_number": p.receipt_number, "paid_on": p.paid_on, "amount": money(p.amount),
            "method": p.method, "method_label": METHOD_LABELS.get(p.method, p.method), "reference": p.reference,
            "voided": p.is_void, "void_reason": p.void_reason,
            "applied": [{"invoice": iid, "invoice_number": by_number[iid].number,
                         "term": {"id": by_number[iid].term_id, "label": term_label(by_number[iid].term)},
                         "amount": money(x)} for iid, x in r.applied],
            "credit": money(r.credit),
        })

    data = {
        "student": _student_block(student),
        "as_at": timezone.localdate(),
        "terms": terms,
        "payments": pay_blocks,
        "ledger": _ledger(invoices, payments),
        "totals": {
            "billed": money(alloc.billed), "paid": money(alloc.paid),
            "balance": money(alloc.balance), "credit": money(alloc.credit),
        },
    }
    return _without_void_reasons(data) if for_student else data


def _without_void_reasons(value):
    """Blank every "void_reason" at any depth, keeping the shape the frontend types expect."""
    if isinstance(value, dict):
        return {k: ("" if k == "void_reason" else _without_void_reasons(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [_without_void_reasons(v) for v in value]
    return value


def _invoice_block(inv, alloc, receipt_of) -> dict:
    r = alloc.invoices[inv.pk]
    return {
        "id": inv.pk, "number": inv.number, "issued_at": stamp(inv.issued_at), "voided": inv.is_void,
        "void_reason": inv.void_reason, "charges": money(inv.charges), "discounts": money(inv.discounts),
        "total": money(inv.computed_total), "paid": money(r.paid), "outstanding": money(r.outstanding),
        "lines": [{"id": l.pk, "kind": l.kind, "description": l.description, "amount": money(l.amount),
                   "adjustment": l.is_adjustment, "created_at": stamp(l.created_at)} for l in inv.lines.all()],
        # Which receipts paid this invoice, and how much of each.
        "paid_by": [{"payment": pid, "receipt_number": receipt_of[pid], "amount": money(x)} for pid, x in r.paid_by],
    }


def _ledger(invoices, payments) -> list:
    """Dated entries with a running balance. Void entries are listed but move nothing.

    An invoice enters at what it billed when issued; each adjustment line (Invoice.add_line)
    is its own entry on the day it was added. The final running balance equals the
    statement's totals.balance (billed minus paid), so the ledger reconciles line by line.
    """
    entries = []
    for inv in invoices:
        at_issue = [l for l in inv.lines.all() if not l.is_adjustment]
        entries.append({
            "date": timezone.localdate(inv.issued_at), "kind": "invoice", "reference": inv.number,
            "description": f"Invoice {inv.number}, {term_label(inv.term)}",
            "term": inv.term_id, "amount": sum((l.signed_amount for l in at_issue), ZERO),
            "voided": inv.is_void, "void_reason": inv.void_reason, "_at": inv.issued_at, "_id": inv.pk,
        })
        for line in inv.lines.all():
            if line.is_adjustment:
                entries.append({
                    "date": timezone.localdate(line.created_at), "kind": "adjustment", "reference": inv.number,
                    "description": f"{'Discount' if line.kind == InvoiceLine.Kind.DISCOUNT else 'Charge'} on "
                                   f"{inv.number}: {line.description}",
                    "term": inv.term_id, "amount": line.signed_amount,
                    # A line on a void invoice was voided with it.
                    "voided": inv.is_void, "void_reason": inv.void_reason, "_at": line.created_at, "_id": line.pk,
                })
    for p in payments:
        ref = f" {p.reference}" if p.reference else ""
        entries.append({
            "date": p.paid_on, "kind": "payment", "reference": p.receipt_number,
            "description": f"Payment, {METHOD_LABELS.get(p.method, p.method)}{ref} (receipt {p.receipt_number})",
            "term": None, "amount": -p.amount,
            "voided": p.is_void, "void_reason": p.void_reason, "_at": p.created_at, "_id": p.pk,
        })
    entries.sort(key=lambda e: (e["date"], _RANK[e["kind"]], e["_at"], e["_id"]))

    running, out = ZERO, []
    for e in entries:
        amount = e.pop("amount")
        del e["_at"], e["_id"]
        if not e["voided"]:
            running += amount
        out.append({**e, "debit": money(amount) if amount > 0 else money(ZERO),
                    "credit": money(-amount) if amount < 0 else money(ZERO), "balance": money(running)})
    return out
