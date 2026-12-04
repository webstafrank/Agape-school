"""Move school.FeeRecord rows into finance: one invoice (+ one opening-balance payment) each.

Owner decision (2026-12-03): FULL migration, with checks.

  Each FeeRecord becomes an invoice for its student and term with one charge line,
  "Term fees (migrated)", for amount_due (no line when amount_due is 0: a zero-total
  invoice), and, when amount_paid > 0, a payment with method `opening_balance` that
  `applies_to` that invoice. The allocation pays an opening balance into its own invoice
  first, so every migrated term shows the same amount_due / amount_paid / balance as its
  FeeRecord did (finance/test_fee_records.py proves it).

  A record that cannot move is NEVER dropped silently. It stays a FeeRecord, the migration
  prints it, and `manage.py fee_records_report` lists it with the reason until it is fixed
  and migrated with `--migrate`. Reasons:
    - not_a_student:  the FeeRecord's user is not a student (invoices are for students).
    - no_class:       the student has no class, and an invoice records the class billed.
    - invoice_exists: the student already has a non-void finance invoice for that term,
                      so the bursar has billed it in finance; adding the old figure would
                      bill the term twice. Compare the two and void one.
    - negative_amount: amount_due or amount_paid is below zero (only raw SQL could do it).

  One FeeRecord shape does change on the way: an OVERPAID record (amount_paid > amount_due,
  a negative FeeRecord balance). Finance holds that excess as credit, which by the owner's
  rule pays the student's oldest debt. The student's overall balance is unchanged, but the
  credit can move to another term. These are migrated and listed in the report as
  "overpaid" so the bursar can see where the credit went.

Written against HISTORICAL models (`apps`), as data migrations must be, so it keeps working
after the real models change. The real models' save() is not used: it would refuse the
explicit document numbers and the opening_balance method, both of which only this code
writes. It does the same things those save() methods do: gapless numbers from
DocumentSequence inside this transaction, the term row lock, and one atomic block per
record. The database constraints (one open invoice per student + term, positive amounts,
unique numbers) still hold underneath.
"""
from decimal import Decimal

from django.contrib.auth.hashers import make_password
from django.db import transaction
from django.db.models import F
from django.utils import timezone

MIGRATED_LINE = "Term fees (migrated)"
SYSTEM_USERNAME = "finance-migration"
ZERO = Decimal("0.00")


class Reason:
    NOT_A_STUDENT = "not_a_student"
    NO_CLASS = "no_class"
    INVOICE_EXISTS = "invoice_exists"
    NEGATIVE_AMOUNT = "negative_amount"
    LABELS = {
        NOT_A_STUDENT: "The account is not a student",
        NO_CLASS: "The student has no class",
        INVOICE_EXISTS: "A finance invoice already exists for this student and term",
        NEGATIVE_AMOUNT: "amount_due or amount_paid is negative",
    }


def _models(apps):
    get = apps.get_model
    return {
        "FeeRecord": get("school", "FeeRecord"), "StudentProfile": get("school", "StudentProfile"),
        "Term": get("school", "Term"), "User": get("accounts", "User"),
        "DocumentSequence": get("finance", "DocumentSequence"), "Invoice": get("finance", "Invoice"),
        "InvoiceLine": get("finance", "InvoiceLine"), "Payment": get("finance", "Payment"),
        "MigratedFeeRecord": get("finance", "MigratedFeeRecord"),
    }


def _term_label(term) -> str:
    return f"Term {term.name.split('-')[-1]} {term.year}"


def _reason(m, record, profile_class) -> str | None:
    if record.amount_due < 0 or record.amount_paid < 0:
        return Reason.NEGATIVE_AMOUNT
    if record.student.role != "student":
        return Reason.NOT_A_STUDENT
    if profile_class is None:
        return Reason.NO_CLASS
    if m["Invoice"].objects.filter(student_id=record.student_id, term_id=record.term_id,
                                   voided_at__isnull=True).exists():
        return Reason.INVOICE_EXISTS
    return None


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


def _class_of(m, student_id):
    profile = m["StudentProfile"].objects.filter(user_id=student_id).select_related("school_class").first()
    return profile.school_class if profile else None


def pending(apps) -> list:
    """FeeRecords not migrated yet, oldest term first, each with the reason it can't move (or None)."""
    m = _models(apps)
    done = set(m["MigratedFeeRecord"].objects.values_list("fee_record_id", flat=True))
    records = (m["FeeRecord"].objects.exclude(pk__in=done).select_related("student", "term")
               .order_by("student__username", "term__start_date", "pk"))
    return [(r, _reason(m, r, _class_of(m, r.student_id))) for r in records]


def unmigrated_report(apps) -> list:
    """Every FeeRecord that has not moved, with why. Empty when the migration is complete."""
    return [_describe(r, reason) for r, reason in pending(apps) if reason]


def _next_number(m, prefix: str, year: int) -> str:
    seq, _ = m["DocumentSequence"].objects.select_for_update().get_or_create(prefix=prefix, year=year)
    m["DocumentSequence"].objects.filter(pk=seq.pk).update(last_value=F("last_value") + 1)
    seq.refresh_from_db(fields=["last_value"])
    return f"{prefix}-{year}-{seq.last_value:05d}"


def _system_user(m):
    """The account the migrated invoices and opening balances are recorded under.

    Inactive with an unusable password: it can never sign in. It exists so "issued by" and
    "received by" say truthfully that no person entered these rows.
    """
    user, _ = m["User"].objects.get_or_create(username=SYSTEM_USERNAME, defaults={
        "role": "bursar", "is_active": False, "password": make_password(None),
        "first_name": "Fee records", "last_name": "(migrated)",
    })
    return user


def _migrate_one(m, record, school_class, system, now, today):
    # Same lock as Invoice.save: nothing else issues an invoice for this term meanwhile.
    list(m["Term"].objects.select_for_update().filter(pk=record.term_id).values_list("pk", flat=True))
    if m["Invoice"].objects.filter(student_id=record.student_id, term_id=record.term_id,
                                   voided_at__isnull=True).exists():
        return Reason.INVOICE_EXISTS
    invoice = m["Invoice"].objects.create(
        number=_next_number(m, "INV", record.term.year), student_id=record.student_id, term_id=record.term_id,
        school_class=school_class, grade=school_class.grade, issued_at=now, issued_by=system,
    )
    if record.amount_due > 0:
        m["InvoiceLine"].objects.create(invoice=invoice, description=MIGRATED_LINE, kind="charge",
                                        amount=record.amount_due, created_at=now, created_by=system)
    payment = None
    if record.amount_paid > 0:
        payment = m["Payment"].objects.create(
            receipt_number=_next_number(m, "RCT", today.year), student_id=record.student_id,
            amount=record.amount_paid, method="opening_balance", reference="", paid_on=today, received_by=system,
            note=f"Paid before the finance module: FeeRecord #{record.pk}, {_term_label(record.term)}",
            applies_to=invoice, created_at=now,
        )
    m["MigratedFeeRecord"].objects.create(
        fee_record_id=record.pk, student_id=record.student_id, term_id=record.term_id,
        amount_due=record.amount_due, amount_paid=record.amount_paid, invoice=invoice, payment=payment,
        migrated_at=now,
    )
    return None


def migrate_fee_records(apps, stdout=None) -> dict:
    """Migrate every FeeRecord that can move. Idempotent: migrated records are skipped.

    Returns {"migrated", "already_migrated", "overpaid", "unmigrated": [...]} and, when
    `stdout` is given, writes a human summary listing every record left behind.
    """
    m = _models(apps)
    already = m["MigratedFeeRecord"].objects.count()
    now, today = timezone.now(), timezone.localdate()
    migrated, overpaid, unmigrated = [], [], []
    system = None
    for record, reason in pending(apps):
        if reason is None:
            with transaction.atomic():
                system = system or _system_user(m)
                reason = _migrate_one(m, record, _class_of(m, record.student_id), system, now, today)
        if reason:
            unmigrated.append(_describe(record, reason))
            continue
        migrated.append(record.pk)
        if record.amount_paid > record.amount_due:
            overpaid.append(_describe(record))

    report = {"migrated": len(migrated), "already_migrated": already, "overpaid": overpaid, "unmigrated": unmigrated}
    if stdout is not None:
        write_report(report, stdout)
    return report


def write_report(report: dict, out) -> None:
    out.write(f"FeeRecord -> finance: {report['migrated']} migrated now, {report['already_migrated']} migrated before, "
              f"{len(report['unmigrated'])} NOT migrated.\n")
    for row in report["overpaid"]:
        out.write(f"  overpaid, excess now held as credit: FeeRecord #{row['fee_record']} {row['username']} "
                  f"{row['term_label']} due {row['amount_due']} paid {row['amount_paid']}\n")
    for row in report["unmigrated"]:
        out.write(f"  NOT migrated: FeeRecord #{row['fee_record']} {row['username']} {row['term_label']} "
                  f"due {row['amount_due']} paid {row['amount_paid']}: {row['reason_label']}\n")
    if report["unmigrated"]:
        out.write("  These stay as FeeRecord rows. Fix them, then run: python manage.py fee_records_report --migrate\n")
