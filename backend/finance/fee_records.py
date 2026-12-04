"""Move school.FeeRecord rows into finance. Every shilling recorded as paid moves.

Owner decisions: FULL migration with checks (2026-12-03), refined 2026-12-04 (decisions 1, 2, 4).

Each FeeRecord ends in one of these states (MigratedFeeRecord.outcome):

  complete             An invoice for the student + term with one charge line, "Term fees
                       (migrated)", for amount_due (none when it is 0: a zero-total invoice),
                       and, when amount_paid > 0, an `opening_balance` payment that
                       `applies_to` that invoice. The allocation pays an opening balance into
                       its own invoice first, so the term keeps its exact amount_due /
                       amount_paid / balance (finance/test_fee_records.py proves it).
  kept_finance_invoice Finance already billed that student + term (the bursar generated it).
                       KEEP THE MONEY: the finance invoice stays the bill, amount_due is not
                       migrated (listed in the report), and amount_paid moves as an
                       opening balance earmarked to that existing invoice.
  awaiting_class       No class can be found for the student, so no invoice can be issued.
                       amount_paid moves as an opening-balance CREDIT (no earmark; it pays the
                       oldest debt). amount_due waits: `fee_records_report --check` exits
                       non-zero until an admin places the student in a class and
                       `fee_records_report --migrate` issues the invoice (-> complete).

Records that move nothing at all stay FeeRecord rows and are listed with the reason:
  not_a_student   the FeeRecord's user is not a student (payments and invoices are for students);
  negative_amount amount_due or amount_paid is below zero (only raw SQL could do it).

Overpaid records (amount_paid > amount_due) migrate as `complete`: the term shows fully paid and
the excess is credit that clears the student's oldest other debt (owner decision 2). They stay
listed in `fee_records_report` afterwards, so the bursar can see where credit came from. The
overpaid list holds every migrated record with amount_paid > amount_due, whatever its outcome
(a kept_finance_invoice clash can be overpaid too), each with its outcome.

Class and dates (critic round 1, defects 5 and 6):
  - The invoice's class is the one the student had THAT year: the class on their results for
    that term, else on any result that year, else their current class if it is in that year,
    else (no record exists) their current class. Migrated invoices never lock a fee table
    (FeeStructureQuerySet._locking_invoices), so a guessed grade cannot freeze anything.
  - issued_at is the term's start (midnight, school time) when that is past, else now; an
    opening balance is paid_on the term's end date when that is past, else the migration day,
    so receipts land in the right year's RCT series and statements read in date order.

Written against HISTORICAL models (`apps`), as data migrations must be, so it keeps working
after the real models change. The real models' save() is not used: it would refuse the
explicit document numbers and the opening_balance method, which only this code writes. It does
what those save() methods do: gapless numbers from DocumentSequence inside the transaction,
the term row lock, one atomic block per record. The database constraints still hold.
"""
from collections import Counter
from datetime import datetime, time
from decimal import Decimal

from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.db.models import F
from django.utils import timezone

MIGRATED_LINE = "Term fees (migrated)"
SYSTEM_USERNAME = "finance-migration"
ZERO = Decimal("0.00")

COMPLETE, KEPT, AWAITING = "complete", "kept_finance_invoice", "awaiting_class"


class Reason:
    NOT_A_STUDENT = "not_a_student"
    NEGATIVE_AMOUNT = "negative_amount"
    NO_CLASS = "no_class"
    INVOICE_EXISTS = "invoice_exists"
    LABELS = {
        NOT_A_STUDENT: "The account is not a student: nothing moved",
        NEGATIVE_AMOUNT: "amount_due or amount_paid is negative: nothing moved",
        NO_CLASS: "No class for the student: amount paid moved as credit, amount due waits for a class",
        INVOICE_EXISTS: "Finance already invoiced this term: that invoice is the bill, amount paid moved onto it",
    }


def _models(apps):
    get = apps.get_model
    return {
        "FeeRecord": get("school", "FeeRecord"), "StudentProfile": get("school", "StudentProfile"),
        "Result": get("school", "Result"), "SchoolClass": get("school", "SchoolClass"), "Term": get("school", "Term"), "User": get("accounts", "User"),
        "DocumentSequence": get("finance", "DocumentSequence"), "Invoice": get("finance", "Invoice"),
        "InvoiceLine": get("finance", "InvoiceLine"), "Payment": get("finance", "Payment"),
        "MigratedFeeRecord": get("finance", "MigratedFeeRecord"),
    }


def _term_label(term) -> str:
    return f"Term {term.name.split('-')[-1]} {term.year}"


def _describe(record, reason=None) -> dict:
    row = {
        "fee_record": record.pk, "student": record.student_id, "username": record.student.username,
        "term": record.term_id, "term_label": _term_label(record.term),
        "amount_due": f"{record.amount_due:.2f}", "amount_paid": f"{record.amount_paid:.2f}",
    }
    if reason:
        row["reason"] = reason
        row["reason_label"] = Reason.LABELS[reason]
    return row


def class_for_term(m, student_id, term):
    """(class, how it was found) for the student in `term`'s year, or (None, None)."""
    for results in (m["Result"].objects.filter(student_id=student_id, term_id=term.pk),
                    m["Result"].objects.filter(student_id=student_id, term__year=term.year)):
        counts = Counter(results.values_list("school_class_id", flat=True))
        if counts:
            class_id = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
            return m["SchoolClass"].objects.get(pk=class_id), "results"
    profile = m["StudentProfile"].objects.filter(user_id=student_id).select_related("school_class").first()
    current = profile.school_class if profile else None
    if current is None:
        return None, None
    return current, "current_class" if current.year == term.year else "current_class_other_year"


def _open_invoice(m, record):
    return m["Invoice"].objects.filter(student_id=record.student_id, term_id=record.term_id,
                                       voided_at__isnull=True).first()


def plan(apps) -> list:
    """What --migrate / the data migration would do now, per FeeRecord not finished yet.

    Returns (record, action, reason, existing MigratedFeeRecord or None). Actions:
    "skip" (nothing can move; reason says why), "complete", "keep" (kept_finance_invoice),
    "await" (awaiting_class), "wait" (already awaiting, still no class), "finish" (awaiting,
    class found now: issue the invoice).
    """
    m = _models(apps)
    rows = {r.fee_record_id: r for r in m["MigratedFeeRecord"].objects.all()}
    out = []
    records = m["FeeRecord"].objects.select_related("student", "term").order_by("student__username",
                                                                              "term__start_date", "pk")
    for record in records:
        row = rows.get(record.pk)
        if row is not None and row.outcome != AWAITING:
            continue
        cls, _ = class_for_term(m, record.student_id, record.term)
        if row is not None:
            ready = cls is not None or _open_invoice(m, record) is not None
            out.append((record, "finish" if ready else "wait", None if ready else Reason.NO_CLASS, row))
        elif record.amount_due < 0 or record.amount_paid < 0:
            out.append((record, "skip", Reason.NEGATIVE_AMOUNT, None))
        elif record.student.role != "student":
            out.append((record, "skip", Reason.NOT_A_STUDENT, None))
        elif _open_invoice(m, record) is not None:
            out.append((record, "keep", Reason.INVOICE_EXISTS, None))
        elif cls is None:
            out.append((record, "await", Reason.NO_CLASS, None))
        else:
            out.append((record, "complete", None, None))
    return out


def _next_number(m, prefix: str, year: int) -> str:
    seq, _ = m["DocumentSequence"].objects.select_for_update().get_or_create(prefix=prefix, year=year)
    m["DocumentSequence"].objects.filter(pk=seq.pk).update(last_value=F("last_value") + 1)
    seq.refresh_from_db(fields=["last_value"])
    return f"{prefix}-{year}-{seq.last_value:05d}"


def _system_user(m):
    """The account migrated rows are recorded under: inactive, unusable password, never signs in.
    It exists so "issued by" and "received by" say truthfully that no person entered them."""
    user, _ = m["User"].objects.get_or_create(username=SYSTEM_USERNAME, defaults={
        "role": "bursar", "is_active": False, "password": make_password(None),
        "first_name": "Fee records", "last_name": "(migrated)",
    })
    return user


def _dates(term, now, today):
    """(issued_at, paid_on): the term's start / end when past, else the migration moment."""
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(term.start_date, time.min), tz)
    return min(start, now), (term.end_date if term.end_date < today else today)


def _issue_invoice(m, record, school_class, system, issued_at):
    invoice = m["Invoice"].objects.create(
        number=_next_number(m, "INV", record.term.year), student_id=record.student_id, term_id=record.term_id,
        school_class=school_class, grade=school_class.grade, issued_at=issued_at, issued_by=system,
    )
    if record.amount_due > 0:
        m["InvoiceLine"].objects.create(invoice=invoice, description=MIGRATED_LINE, kind="charge",
                                        amount=record.amount_due, created_at=issued_at, created_by=system)
    return invoice


def _opening_payment(m, record, system, paid_on, now, applies_to, why):
    if record.amount_paid <= 0:
        return None
    return m["Payment"].objects.create(
        receipt_number=_next_number(m, "RCT", paid_on.year), student_id=record.student_id,
        amount=record.amount_paid, method="opening_balance", reference="", paid_on=paid_on, received_by=system,
        note=f"Paid before the finance module: FeeRecord #{record.pk}, {_term_label(record.term)}. {why}",
        applies_to=applies_to, created_at=now,
    )


def _apply(m, record, action, row, system, now, today) -> str | None:
    """Do one record's action under the term lock. Returns the action actually taken."""
    # Same lock as Invoice.save: nothing else issues an invoice for this term meanwhile.
    list(m["Term"].objects.select_for_update().filter(pk=record.term_id).values_list("pk", flat=True))
    issued_at, paid_on = _dates(record.term, now, today)
    existing = _open_invoice(m, record)
    if action == "finish" and existing is not None:
        # Finance billed the term while this record waited for a class: that invoice is the
        # bill (owner decision 4); the credit already moved pays it, oldest debt first.
        m["MigratedFeeRecord"].objects.filter(pk=row.pk).update(outcome=KEPT)
        return "keep"
    if action == "complete" and existing is not None:
        action = "keep"  # finance invoiced this term since the plan was made
    if action == "finish":
        cls, _ = class_for_term(m, record.student_id, record.term)
        invoice = _issue_invoice(m, record, cls, system, issued_at)
        m["MigratedFeeRecord"].objects.filter(pk=row.pk).update(outcome=COMPLETE, invoice=invoice)
        return "finish"
    if action == "keep":
        payment = _opening_payment(m, record, system, paid_on, now, existing,
                                   f"Finance invoice {existing.number} is the bill for this term.")
        invoice, outcome = None, KEPT
    elif action == "await":
        payment = _opening_payment(m, record, system, paid_on, now, None, "Held as credit: no class yet.")
        invoice, outcome = None, AWAITING
    else:
        cls, _ = class_for_term(m, record.student_id, record.term)
        invoice = _issue_invoice(m, record, cls, system, issued_at)
        payment = _opening_payment(m, record, system, paid_on, now, invoice, "")
        outcome = COMPLETE
    m["MigratedFeeRecord"].objects.create(
        fee_record_id=record.pk, student_id=record.student_id, term_id=record.term_id,
        amount_due=record.amount_due, amount_paid=record.amount_paid, outcome=outcome,
        invoice=invoice, payment=payment, migrated_at=now,
    )
    return action


def migrate_fee_records(apps, stdout=None) -> dict:
    """Migrate every FeeRecord as far as it can go now. Idempotent. Returns the report."""
    m = _models(apps)
    now, today = timezone.now(), timezone.localdate()
    done = Counter()
    system = None
    for record, action, _reason, row in plan(apps):
        if action in ("skip", "wait"):
            continue
        with transaction.atomic():
            system = system or _system_user(m)
            done[_apply(m, record, action, row, system, now, today)] += 1
    result = report(apps)
    result["now"] = {"complete": done["complete"], "kept_finance_invoice": done["keep"],
                     "awaiting_class": done["await"], "finished": done["finish"]}
    if stdout is not None:
        write_report(result, stdout)
    return result


def report(apps) -> dict:
    """Where every FeeRecord stands. Read-only; `fee_records_report` prints it.

    `blocking` is what the deploy gate (`fee_records_report --check`) fails on: records left
    behind with money on them (nothing moved), records awaiting a class with an unpaid amount
    due, and records that could move right now but have not.
    """
    m = _models(apps)
    rows = list(m["MigratedFeeRecord"].objects.select_related("student", "term", "payment__applies_to"))
    records = {r.pk: r for r in m["FeeRecord"].objects.select_related("student", "term")}
    pending = plan(apps)
    unmigrated = [_describe(r, reason) for r, action, reason, _ in pending if action == "skip"]
    movable = [_describe(r) for r, action, _, _ in pending if action in ("complete", "keep", "await", "finish")]
    awaiting = [{**_describe(records[row.fee_record_id], Reason.NO_CLASS), "credit_receipt":
                 row.payment.receipt_number if row.payment else None}
                for row in rows if row.outcome == AWAITING and row.fee_record_id in records]
    kept_rows = [row for row in rows if row.outcome == KEPT and row.fee_record_id in records]
    # A record that waited for a class and was then billed by finance kept that invoice, but its
    # money had already moved as unearmarked credit (no applies_to): name the term's open
    # finance invoice instead (critic round 2, defect C: it printed "-> None").
    term_invoices = {}
    if any(not (row.payment and row.payment.applies_to) for row in kept_rows):
        for inv in m["Invoice"].objects.filter(voided_at__isnull=True,
                                               student_id__in={row.student_id for row in kept_rows},
                                               term_id__in={row.term_id for row in kept_rows}).order_by("pk"):
            term_invoices.setdefault((inv.student_id, inv.term_id), inv.number)
    kept = []
    for row in kept_rows:
        earmarked = bool(row.payment and row.payment.applies_to)
        kept.append({**_describe(records[row.fee_record_id], Reason.INVOICE_EXISTS),
                     "invoice_number": (row.payment.applies_to.number if earmarked
                                        else term_invoices.get((row.student_id, row.term_id))),
                     "earmarked": earmarked,
                     "receipt": row.payment.receipt_number if row.payment else None})
    # Owner decision 2: every overpaid record whose money moved, whatever its outcome. A clash
    # (kept_finance_invoice) can be overpaid too (critic round 2, defect C).
    overpaid = [{**_describe(records[row.fee_record_id]), "outcome": row.outcome} for row in rows
                if row.amount_paid > row.amount_due and row.fee_record_id in records]
    blocking = ([u for u in unmigrated if Decimal(u["amount_due"]) or Decimal(u["amount_paid"])]
                + [a for a in awaiting if Decimal(a["amount_due"]) > 0] + movable)
    return {
        "total_fee_records": len(records),
        "migrated": sum(1 for row in rows if row.outcome == COMPLETE),
        "kept_finance_invoice": kept,
        "awaiting_class": awaiting,
        "unmigrated": unmigrated,
        "movable_now": movable,
        "overpaid": overpaid,
        "blocking": blocking,
        "paid_moved": f"{sum((row.payment.amount for row in rows if row.payment), ZERO):.2f}",
        "paid_recorded": f"{sum((r.amount_paid for r in records.values() if r.amount_paid > 0), ZERO):.2f}",
    }


OUTCOME_TEXT = {COMPLETE: "migrated", KEPT: "finance invoice kept", AWAITING: "awaiting a class"}


def _kept_line(r) -> str:
    invoice = r["invoice_number"] or "no open finance invoice for that term"
    if not r["receipt"]:
        return f" -> {invoice}"
    if r["earmarked"]:
        return f" -> {invoice}, receipt {r['receipt']}"
    return f" -> {invoice}, credit on receipt {r['receipt']} (moved before the invoice; pays the oldest debt)"


def write_report(result: dict, out) -> None:
    now = result.get("now")
    if now:
        out.write(f"FeeRecord -> finance, this run: {now['complete']} migrated, {now['finished']} finished after "
                  f"a class was set, {now['kept_finance_invoice']} kept the finance invoice, "
                  f"{now['awaiting_class']} awaiting a class.\n")
    out.write(f"FeeRecords: {result['total_fee_records']} in total, {result['migrated']} fully migrated. "
              f"Paid money recorded on FeeRecords: {result['paid_recorded']}, moved into finance: "
              f"{result['paid_moved']}.\n")

    def section(title, rows, extra=lambda r: ""):
        if rows:
            out.write(f"{title} ({len(rows)}):\n")
            for r in rows:
                out.write(f"  FeeRecord #{r['fee_record']} {r['username']} {r['term_label']} due {r['amount_due']} "
                          f"paid {r['amount_paid']}{extra(r)}\n")

    section("NOT migrated, nothing moved", result["unmigrated"], lambda r: f": {r['reason_label']}")
    section("Awaiting a class (amount paid held as credit; amount due not billed yet)", result["awaiting_class"],
            lambda r: f", credit on {r['credit_receipt']}" if r["credit_receipt"] else "")
    section("Finance invoice kept as the bill (amount due not migrated; amount paid moved onto it)",
            result["kept_finance_invoice"],
            _kept_line)
    section("Overpaid (the excess is credit that pays the student's oldest other debt)", result["overpaid"],
            lambda r: "" if r["outcome"] == COMPLETE else f" ({OUTCOME_TEXT[r['outcome']]})")
    section("Can be migrated now", result["movable_now"])
    if result["blocking"]:
        out.write(f"DEPLOY GATE: {len(result['blocking'])} record(s) still need attention. Fix them, then run "
                  "python manage.py fee_records_report --migrate\n")
