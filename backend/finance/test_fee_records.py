"""The FeeRecord -> finance data migration (finance/fee_records.py, finance.0003).

The balance-identity test seeds FeeRecords of every shape the old admin could produce,
runs the migration function, and checks that every migrated student's per-term
amount_due / amount_paid / balance on /api/school/fees/ (the student portal's Fees page)
is identical to the FeeRecord it came from. Records that cannot move must be listed,
never dropped.
"""
import importlib
import io
import json
from decimal import Decimal as D

import pytest
from django.core.management import call_command
from django.utils import timezone

from school.models import FeeRecord, StudentProfile

from .conftest import client_for
from .fee_records import MIGRATED_LINE, SYSTEM_USERNAME, migrate_fee_records, unmigrated_report
from .management.commands.fee_records_report import historical_apps
from .models import DocumentSequence, Invoice, MigratedFeeRecord, Payment

FEES = "/api/school/fees/"
migration_0003 = importlib.import_module("finance.migrations.0003_migrate_fee_records")


def record(student, term, due, paid):
    return FeeRecord.objects.create(student=student, term=term, amount_due=D(due), amount_paid=D(paid))


def run():
    return migrate_fee_records(historical_apps())


def fees_of(student):
    """The student's Fees page, keyed by term id: (amount_due, amount_paid, balance)."""
    rows = client_for(student).get(FEES).json()
    return {r["term"]: (r["amount_due"], r["amount_paid"], r["balance"]) for r in rows}


@pytest.fixture
def world(school):
    s = school
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    s.dee = s.student("S-DEE", s.pp1, first_name="Dee")
    s.eve = s.student("S-EVE", s.g4_blue, active=False, first_name="Eve")
    s.fay = s.student("S-FAY", None, first_name="Fay")
    s.gus = s.student("S-GUS", s.g7, first_name="Gus")
    s.hal = s.student("S-HAL", s.g7, first_name="Hal")
    # Gus was already billed for Term 1 in finance before the migration ran.
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar, student=s.gus)
    s.movable = [
        record(s.amy, s.t1, "30000.00", "30000.00"),
        record(s.amy, s.t2, "32000.00", "14500.00"),
        record(s.ben, s.t1, "30000.00", "0.00"),       # owes Term 1 ...
        record(s.ben, s.t2, "30000.00", "30000.00"),   # ... but paid Term 2: must stay that way
        record(s.cal, s.t1, "0.00", "0.00"),           # nothing billed: a zero-total invoice
        record(s.cal, s.t_next, "25000.55", "25000.55"),
        record(s.dee, s.t1, "18000.00", "17999.99"),
        record(s.eve, s.t1, "1000.00", "200.00"),      # has left the school, still owes
        record(s.gus, s.t2, "9000.00", "9000.00"),
    ]
    s.stuck = {
        record(s.fay, s.t1, "5000.00", "1000.00").pk: "no_class",
        record(s.gus, s.t1, "12000.00", "5000.00").pk: "invoice_exists",
        record(s.teacher, s.t1, "100.00", "0.00").pk: "not_a_student",
        record(s.hal, s.t1, "-5.00", "0.00").pk: "negative_amount",
    }
    return s


def test_every_migrated_term_shows_identical_figures_before_and_after(world):
    before = {(r.student_id, r.term_id): (f"{r.amount_due:.2f}", f"{r.amount_paid:.2f}", f"{r.balance:.2f}")
              for r in world.movable}
    report = run()
    assert report["migrated"] == len(world.movable)
    after = {}
    for student in {r.student for r in world.movable}:
        for term_id, figures in fees_of(student).items():
            after[(student.pk, term_id)] = figures
    for key, figures in before.items():
        assert after[key] == figures, key
    # The pages show nothing that was not there before, except Gus's finance-issued Term 1.
    assert set(after) - set(before) == {(world.gus.pk, world.t1.pk)}


def test_records_that_cannot_move_are_listed_never_dropped(world):
    report = run()
    assert {r["fee_record"]: r["reason"] for r in report["unmigrated"]} == world.stuck
    assert {r["fee_record"]: r["reason"] for r in unmigrated_report(historical_apps())} == world.stuck
    # Accounted for, every one: migrated or listed. None vanished.
    assert MigratedFeeRecord.objects.count() + len(report["unmigrated"]) == FeeRecord.objects.count()
    # The ones left behind are still FeeRecords, untouched.
    assert FeeRecord.objects.filter(pk__in=world.stuck).count() == len(world.stuck)
    # And nothing was written for them in finance.
    assert not Invoice.objects.filter(student__in=[world.fay, world.teacher, world.hal]).exists()
    assert Invoice.objects.filter(student=world.gus, term=world.t1).count() == 1


def test_what_the_migration_writes(world):
    run()
    amy_t2 = MigratedFeeRecord.objects.get(student=world.amy, term=world.t2)
    inv = amy_t2.invoice
    assert (inv.term, inv.school_class, inv.grade) == (world.t2, world.g4_blue, "grade-4")
    assert [(l.description, l.kind, l.amount, l.is_adjustment) for l in inv.lines.all()] == [
        (MIGRATED_LINE, "charge", D("32000.00"), False)]
    pay = amy_t2.payment
    assert (pay.method, pay.amount, pay.applies_to, pay.reference) == ("opening_balance", D("14500.00"), inv, "")
    assert f"FeeRecord #{amy_t2.fee_record_id}" in pay.note
    assert pay.paid_on == timezone.localdate() and pay.receipt_number.startswith(f"RCT-{pay.paid_on.year}-")
    # A zero-due record: invoice with no lines; nothing paid: no payment.
    zero = MigratedFeeRecord.objects.get(student=world.cal, term=world.t1)
    assert zero.invoice.lines.count() == 0 and zero.payment is None
    # Recorded under a system account that can never sign in.
    system = inv.issued_by
    assert system.username == SYSTEM_USERNAME and not system.is_active and not system.has_usable_password()
    assert pay.received_by == system
    assert client_for(world.bursar).post("/api/auth/token/", {"username": SYSTEM_USERNAME, "password": ""},
                                         format="json").status_code in (400, 401)


def test_numbers_are_gapless_and_continue_the_existing_sequences(world):
    run()
    numbers = sorted(Invoice.objects.filter(term__year=2027).values_list("number", flat=True))
    assert numbers == [f"INV-2027-{n:05d}" for n in range(1, len(numbers) + 1)]
    year = timezone.localdate().year
    receipts = sorted(Payment.objects.values_list("receipt_number", flat=True))
    assert receipts == [f"RCT-{year}-{n:05d}" for n in range(1, len(receipts) + 1)]
    assert DocumentSequence.objects.get(prefix="RCT", year=year).last_value == len(receipts)
    # A payment recorded afterwards follows straight on.
    after = Payment.objects.create(student=world.amy, amount=D("10.00"), method="cash", received_by=world.bursar)
    assert after.receipt_number == f"RCT-{year}-{len(receipts) + 1:05d}"


def test_running_it_again_changes_nothing(world):
    first = run()
    counts = (Invoice.objects.count(), Payment.objects.count(), MigratedFeeRecord.objects.count())
    second = run()
    assert second["migrated"] == 0 and second["already_migrated"] == first["migrated"]
    assert (Invoice.objects.count(), Payment.objects.count(), MigratedFeeRecord.objects.count()) == counts


def test_overpaid_records_keep_the_students_overall_balance_and_are_reported(school):
    s = school
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    # Ben paid 20 too much in Term 1 and 20 too little in Term 2: overall he owes nothing.
    record(s.ben, s.t1, "100.00", "120.00")
    record(s.ben, s.t2, "100.00", "80.00")
    # Amy overpaid her only term: the credit stays on that term, exactly as before.
    record(s.amy, s.t1, "100.00", "120.00")
    report = run()
    assert [r["username"] for r in report["overpaid"]] == ["S-AMY", "S-BEN"]
    # Ben: finance holds the 20 as credit, which pays his oldest debt (Term 2's 20).
    ben = fees_of(s.ben)
    assert ben == {s.t1.pk: ("100.00", "100.00", "0.00"), s.t2.pk: ("100.00", "100.00", "0.00")}
    assert sum(D(b) for _, _, b in ben.values()) == D("100.00") - D("120.00") + D("100.00") - D("80.00")
    assert fees_of(s.amy) == {s.t1.pk: ("100.00", "120.00", "-20.00")}


def test_the_report_command_lists_checks_and_migrates_once_fixed(world):
    run()
    out = io.StringIO()
    call_command("fee_records_report", stdout=out)
    text = out.getvalue()
    assert "4 FeeRecord(s) cannot be migrated yet" in text
    assert "S-FAY Term 1 2027 due 5000.00 paid 1000.00: The student has no class" in text
    with pytest.raises(SystemExit) as exit_:
        call_command("fee_records_report", "--check", stdout=io.StringIO())
    assert exit_.value.code == 1

    as_json = io.StringIO()
    call_command("fee_records_report", "--json", stdout=as_json)
    assert {r["username"] for r in json.loads(as_json.getvalue())} == {"S-FAY", "S-GUS", "STAFF-1", "S-HAL"}

    # The school gives Fay a class; the bursar moves her record.
    StudentProfile.objects.filter(user=world.fay).update(school_class=world.g4_red)
    out = io.StringIO()
    call_command("fee_records_report", "--migrate", stdout=out)
    assert "1 migrated now" in out.getvalue()
    assert fees_of(world.fay) == {world.t1.pk: ("5000.00", "1000.00", "4000.00")}
    assert "S-FAY" not in json.dumps(unmigrated_report(historical_apps()))


def test_the_migration_prints_what_it_left_behind(world, capsys):
    migration_0003.forward(historical_apps(), None)
    printed = capsys.readouterr().out
    assert f"{len(world.movable)} migrated now" in printed and "4 NOT migrated" in printed
    assert "NOT migrated: FeeRecord" in printed and "fee_records_report --migrate" in printed


def test_the_migration_reverses_only_while_it_has_moved_nothing(world):
    migration_0003.backward(historical_apps(), None)  # nothing migrated yet: allowed
    run()
    with pytest.raises(RuntimeError, match="cannot be reversed"):
        migration_0003.backward(historical_apps(), None)


def test_fee_records_are_read_only_in_django_admin(world, rf):
    # Editing one would change nothing a student sees any more, so the admin cannot.
    from django.contrib import admin

    request = rf.get("/admin/")
    request.user = type(world.admin).objects.create_superuser(username="root", password="pw-not-real-123")
    model_admin = admin.site._registry[FeeRecord]
    obj = FeeRecord.objects.first()
    assert not model_admin.has_add_permission(request)
    assert not model_admin.has_change_permission(request, obj)
    assert not model_admin.has_delete_permission(request, obj)


def test_migrated_records_appear_on_the_statement(world):
    run()
    body = client_for(world.bursar).get(f"/api/finance/students/{world.amy.pk}/statement/").json()
    assert body["totals"] == {"billed": "62000.00", "paid": "44500.00", "balance": "17500.00", "credit": "0.00"}
    assert [(t["term"]["label"], t["balance"]) for t in body["terms"]] == [("Term 1 2027", "0.00"),
                                                                          ("Term 2 2027", "17500.00")]
    assert {e["description"].split(",")[0] for e in body["ledger"] if e["kind"] == "payment"} == {
        "Payment"}
    assert all("Opening balance (migrated)" in e["description"] for e in body["ledger"] if e["kind"] == "payment")
