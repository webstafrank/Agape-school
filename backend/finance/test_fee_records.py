"""The FeeRecord -> finance data migration (finance/fee_records.py, finance.0003).

The balance-identity test seeds FeeRecords of every shape the old admin could produce,
runs the migration function, and checks:
  - every fully migrated record's term shows identical amount_due / amount_paid / balance on
    /api/school/fees/ (the student portal's Fees page);
  - no paid money is lost anywhere: the opening-balance payments add up to exactly the
    FeeRecords' amount_paid, including the clash and no-class records (owner decision 4).
Records that cannot move are listed, never dropped, and block the deploy gate.
"""
import importlib
import io
import json
from datetime import date, datetime, time
from decimal import Decimal as D

import pytest
from django.core.management import call_command
from django.db.models import Sum
from django.utils import timezone

from school.models import FeeRecord, Result, SchoolClass, StudentProfile, Subject, Term

from .conftest import client_for
from .fee_records import MIGRATED_LINE, SYSTEM_USERNAME, migrate_fee_records, report
from .management.commands.fee_records_report import historical_apps
from .models import DocumentSequence, FeeStructure, Invoice, MigratedFeeRecord, Payment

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


def opening_total():
    return Payment.objects.filter(method="opening_balance").aggregate(s=Sum("amount"))["s"] or D("0")


@pytest.fixture
def world(school):
    s = school
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    s.dee = s.student("S-DEE", s.pp1, first_name="Dee")
    s.eve = s.student("S-EVE", s.g4_blue, active=False, first_name="Eve")
    s.fay = s.student("S-FAY", None, first_name="Fay")
    s.gus = s.student("S-GUS", s.g7, first_name="Gus")
    s.hal = s.student("S-HAL", s.g7, first_name="Hal")
    # Gus was already billed for Term 1 in finance (Grade 7 tuition 24,000) before the migration.
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar, student=s.gus)
    s.gus_t1 = Invoice.objects.get(student=s.gus, term=s.t1)
    s.complete = [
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
    s.gus_clash = record(s.gus, s.t1, "12000.00", "5000.00")
    s.fay_rec = record(s.fay, s.t1, "5000.00", "1000.00")
    s.skipped = {
        record(s.teacher, s.t1, "100.00", "0.00").pk: "not_a_student",
        record(s.hal, s.t1, "-5.00", "0.00").pk: "negative_amount",
    }
    return s


def test_every_fully_migrated_term_shows_identical_figures_and_no_paid_money_is_lost(world):
    before = {(r.student_id, r.term_id): (f"{r.amount_due:.2f}", f"{r.amount_paid:.2f}", f"{r.balance:.2f}")
              for r in world.complete}
    result = run()
    assert result["now"] == {"complete": len(world.complete), "kept_finance_invoice": 1, "awaiting_class": 1,
                             "finished": 0}
    after = {}
    for student in {r.student for r in world.complete}:
        for term_id, figures in fees_of(student).items():
            after[(student.pk, term_id)] = figures
    for key, figures in before.items():
        assert after[key] == figures, key
    # Not one shilling recorded as paid is lost, clashes and no-class records included.
    recorded = FeeRecord.objects.aggregate(s=Sum("amount_paid"))["s"]
    assert opening_total() == recorded == D("132700.54")
    assert result["paid_moved"] == result["paid_recorded"] == "132700.54"


def test_a_clash_keeps_the_finance_invoice_and_moves_the_money_onto_it(world):
    run()
    row = MigratedFeeRecord.objects.get(fee_record_id=world.gus_clash.pk)
    assert (row.outcome, row.invoice) == ("kept_finance_invoice", None)
    assert (row.payment.amount, row.payment.applies_to) == (D("5000.00"), world.gus_t1)
    assert Invoice.objects.filter(student=world.gus, term=world.t1).count() == 1  # never billed twice
    # Gus's page: the finance invoice is the bill, his 5,000 is on it.
    assert fees_of(world.gus)[world.t1.pk] == ("24000.00", "5000.00", "19000.00")
    kept = report(historical_apps())["kept_finance_invoice"]
    assert [(k["fee_record"], k["invoice_number"], k["amount_due"]) for k in kept] == [
        (world.gus_clash.pk, world.gus_t1.number, "12000.00")]


def test_no_class_moves_the_money_as_credit_and_gates_the_deploy_until_fixed(world):
    run()
    row = MigratedFeeRecord.objects.get(fee_record_id=world.fay_rec.pk)
    assert (row.outcome, row.invoice, row.payment.applies_to) == ("awaiting_class", None, None)
    statement = client_for(world.bursar).get(f"/api/finance/students/{world.fay.pk}/statement/").json()
    assert statement["totals"] == {"billed": "0.00", "paid": "1000.00", "balance": "-1000.00", "credit": "1000.00"}
    assert [a["fee_record"] for a in report(historical_apps())["awaiting_class"]] == [world.fay_rec.pk]
    with pytest.raises(SystemExit) as gate:
        call_command("fee_records_report", "--check", stdout=io.StringIO())
    assert gate.value.code == 1

    # An admin places Fay in a class; the bursar finishes her record.
    StudentProfile.objects.filter(user=world.fay).update(school_class=world.g4_red)
    out = io.StringIO()
    call_command("fee_records_report", "--migrate", stdout=out)
    assert "1 finished after a class was set" in out.getvalue()
    row.refresh_from_db()
    assert row.outcome == "complete" and row.invoice.grade == "grade-4"
    assert fees_of(world.fay) == {world.t1.pk: ("5000.00", "1000.00", "4000.00")}
    assert Payment.objects.filter(student=world.fay).count() == 1  # the money moved once, not twice


def test_the_gate_lists_every_blocker_and_passes_once_nothing_blocks(world):
    run()
    blocking = {b["fee_record"] for b in report(historical_apps())["blocking"]}
    assert blocking == {world.fay_rec.pk, *world.skipped}
    FeeRecord.objects.filter(pk__in=list(world.skipped)).delete()
    StudentProfile.objects.filter(user=world.fay).update(school_class=world.g4_red)
    call_command("fee_records_report", "--migrate", stdout=io.StringIO())
    out = io.StringIO()
    call_command("fee_records_report", "--check", stdout=out)  # no SystemExit: the gate is open
    assert "Nothing blocks" in out.getvalue()


def test_records_that_move_nothing_are_listed_never_dropped(world):
    result = run()
    assert {r["fee_record"]: r["reason"] for r in result["unmigrated"]} == world.skipped
    assert FeeRecord.objects.filter(pk__in=world.skipped).count() == len(world.skipped)
    assert not Invoice.objects.filter(student__in=[world.teacher, world.hal]).exists()
    # Every FeeRecord is accounted for: a MigratedFeeRecord row, or listed as unmigrated.
    assert MigratedFeeRecord.objects.count() + len(result["unmigrated"]) == FeeRecord.objects.count()


def test_what_the_migration_writes(world):
    run()
    amy_t2 = MigratedFeeRecord.objects.get(student=world.amy, term=world.t2)
    inv = amy_t2.invoice
    assert (amy_t2.outcome, inv.term, inv.school_class, inv.grade) == ("complete", world.t2, world.g4_blue, "grade-4")
    assert [(l.description, l.kind, l.amount, l.is_adjustment) for l in inv.lines.all()] == [
        (MIGRATED_LINE, "charge", D("32000.00"), False)]
    pay = amy_t2.payment
    assert (pay.method, pay.amount, pay.applies_to, pay.reference) == ("opening_balance", D("14500.00"), inv, "")
    assert f"FeeRecord #{amy_t2.fee_record_id}" in pay.note
    # Term 2 2027 has not ended yet: paid on the migration day.
    assert pay.paid_on == timezone.localdate() and pay.receipt_number.startswith(f"RCT-{pay.paid_on.year}-")
    zero = MigratedFeeRecord.objects.get(student=world.cal, term=world.t1)
    assert zero.invoice.lines.count() == 0 and zero.payment is None
    system = inv.issued_by
    assert system.username == SYSTEM_USERNAME and not system.is_active and not system.has_usable_password()
    assert pay.received_by == system


def test_past_terms_use_that_years_class_their_own_dates_and_lock_nothing(school):
    """Critic round 1, defects 5 and 6."""
    s = school
    y = timezone.localdate().year - 1
    past = Term.objects.create(year=y, name="term-3", start_date=date(y, 9, 1), end_date=date(y, 11, 27))
    g3_last_year = SchoolClass.objects.create(name="Grade 3 Blue", grade="grade-3", year=y)
    maths = Subject.objects.create(name="Mathematics", code="maths")
    Result.objects.create(student=s.amy, school_class=g3_last_year, subject=maths, term=past, score=70)
    record(s.amy, past, "15000.00", "15000.00")
    record(s.ben, past, "15000.00", "2000.00")  # no result recorded: falls back to his current class
    run()
    amy = MigratedFeeRecord.objects.get(student=s.amy, term=past)
    assert (amy.invoice.school_class, amy.invoice.grade) == (g3_last_year, "grade-3")
    # Dated in the term, so the receipt is in that year's series and the ledger reads in order.
    assert amy.payment.paid_on == date(y, 11, 27) and amy.payment.receipt_number == f"RCT-{y}-00001"
    assert timezone.localtime(amy.invoice.issued_at) == timezone.make_aware(datetime.combine(date(y, 9, 1), time.min))
    ledger = client_for(s.bursar).get(f"/api/finance/students/{s.amy.pk}/statement/").json()["ledger"]
    assert [(e["date"], e["kind"], e["balance"]) for e in ledger] == [
        (f"{y}-09-01", "invoice", "15000.00"), (f"{y}-11-27", "payment", "0.00")]
    ben = MigratedFeeRecord.objects.get(student=s.ben, term=past)
    assert ben.invoice.grade == "grade-4"  # a guess, and therefore...
    # ...migrated invoices never lock a fee table, past or present.
    assert not FeeStructure.objects.locked_for(past, "grade-4")
    assert not FeeStructure.objects.locked_for(past, "grade-3")
    s.fee(past, "grade-4", s.tuition, "14000.00")  # allowed
    # A migrated term still counts as invoiced: generating it does not bill these students twice.
    assert Invoice.objects.generate_for_term(past, issued_by=s.bursar)["already_invoiced"] == 2


def test_migrated_current_term_invoices_do_not_lock_the_fee_table_either(world):
    run()
    assert FeeStructure.objects.filter(term=world.t2, grade="grade-4").exists()
    assert not FeeStructure.objects.locked_for(world.t2, "grade-4")
    assert "grade-4" not in FeeStructure.objects.locked_grades(world.t2)
    assert FeeStructure.objects.locked_for(world.t1, "grade-7")  # Gus's real finance invoice still locks


def test_numbers_are_gapless_and_continue_the_existing_sequences(world):
    run()
    numbers = sorted(Invoice.objects.filter(term__year=2027).values_list("number", flat=True))
    assert numbers == [f"INV-2027-{n:05d}" for n in range(1, len(numbers) + 1)]
    year = timezone.localdate().year
    receipts = sorted(Payment.objects.values_list("receipt_number", flat=True))
    assert receipts == [f"RCT-{year}-{n:05d}" for n in range(1, len(receipts) + 1)]
    assert DocumentSequence.objects.get(prefix="RCT", year=year).last_value == len(receipts)
    after = Payment.objects.create(student=world.amy, amount=D("10.00"), method="cash", received_by=world.bursar)
    assert after.receipt_number == f"RCT-{year}-{len(receipts) + 1:05d}"


def test_running_it_again_changes_nothing(world):
    run()
    counts = (Invoice.objects.count(), Payment.objects.count(), MigratedFeeRecord.objects.count())
    second = run()
    assert second["now"] == {"complete": 0, "kept_finance_invoice": 0, "awaiting_class": 0, "finished": 0}
    assert (Invoice.objects.count(), Payment.objects.count(), MigratedFeeRecord.objects.count()) == counts


def test_overpaid_records_keep_the_overall_balance_and_stay_listed_afterwards(school):
    s = school
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    # Ben paid 20 too much in Term 1 and 20 too little in Term 2: overall he owes nothing.
    record(s.ben, s.t1, "100.00", "120.00")
    record(s.ben, s.t2, "100.00", "80.00")
    # Amy overpaid her only term: the credit stays on that term, exactly as before.
    record(s.amy, s.t1, "100.00", "120.00")
    run()
    ben = fees_of(s.ben)
    assert ben == {s.t1.pk: ("100.00", "100.00", "0.00"), s.t2.pk: ("100.00", "100.00", "0.00")}
    assert fees_of(s.amy) == {s.t1.pk: ("100.00", "120.00", "-20.00")}
    # Critic defect 8: still listed by the report command long after the migration ran.
    as_json = io.StringIO()
    call_command("fee_records_report", "--json", stdout=as_json)
    assert sorted(r["username"] for r in json.loads(as_json.getvalue())["overpaid"]) == ["S-AMY", "S-BEN"]
    text = io.StringIO()
    call_command("fee_records_report", stdout=text)
    assert "Overpaid" in text.getvalue() and "S-BEN Term 1 2027 due 100.00 paid 120.00" in text.getvalue()


def test_an_overpaid_record_that_kept_a_finance_invoice_is_listed_as_overpaid(school):
    """Critic round 2, defect C(1): only `complete` rows were listed, so this credit was not."""
    s = school
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar, student=s.ben)
    ben_t1 = Invoice.objects.get(student=s.ben, term=s.t1)
    clash = record(s.ben, s.t1, "12000.00", "25000.00")
    run()
    assert MigratedFeeRecord.objects.get(fee_record_id=clash.pk).outcome == "kept_finance_invoice"
    total = ben_t1.total
    assert fees_of(s.ben)[s.t1.pk] == (f"{total:.2f}", "25000.00", f"{total - D('25000.00'):.2f}")
    overpaid = report(historical_apps())["overpaid"]
    assert [(o["fee_record"], o["outcome"]) for o in overpaid] == [(clash.pk, "kept_finance_invoice")]
    text = io.StringIO()
    call_command("fee_records_report", stdout=text)
    assert "S-BEN Term 1 2027 due 12000.00 paid 25000.00 (finance invoice kept)" in text.getvalue()


def test_a_record_billed_while_awaiting_a_class_names_the_invoice_it_kept(school):
    """Critic round 2, defect C(2): awaiting -> finance billed the term -> kept printed "-> None",
    because the credit moved before the invoice existed and is not earmarked to it."""
    s = school
    gus = s.student("S-GUS", None, first_name="Gus")
    waiting = record(gus, s.t1, "4000.00", "1000.00")
    run()
    assert MigratedFeeRecord.objects.get(fee_record_id=waiting.pk).outcome == "awaiting_class"
    StudentProfile.objects.filter(user=gus).update(school_class=s.g4_blue)
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar, student=gus)
    gus_t1 = Invoice.objects.get(student=gus, term=s.t1)
    run()
    row = MigratedFeeRecord.objects.get(fee_record_id=waiting.pk)
    assert row.outcome == "kept_finance_invoice" and row.payment.applies_to is None
    kept = report(historical_apps())["kept_finance_invoice"]
    assert [(k["fee_record"], k["invoice_number"], k["earmarked"], k["receipt"]) for k in kept] == [
        (waiting.pk, gus_t1.number, False, row.payment.receipt_number)]
    text = io.StringIO()
    call_command("fee_records_report", stdout=text)
    printed = text.getvalue()
    assert "None" not in printed
    assert f"S-GUS Term 1 2027 due 4000.00 paid 1000.00 -> {gus_t1.number}, credit on receipt " \
           f"{row.payment.receipt_number}" in printed


def test_the_migration_prints_what_it_left_behind(world, capsys):
    migration_0003.forward(historical_apps(), None)
    printed = capsys.readouterr().out
    assert f"{len(world.complete)} migrated" in printed
    assert "Awaiting a class" in printed and "S-FAY" in printed
    assert "Finance invoice kept as the bill" in printed and world.gus_t1.number in printed
    assert "NOT migrated, nothing moved" in printed and "DEPLOY GATE" in printed


def test_the_migration_reverses_only_while_it_has_moved_nothing(world):
    migration_0003.backward(historical_apps(), None)
    run()
    with pytest.raises(RuntimeError, match="cannot be reversed"):
        migration_0003.backward(historical_apps(), None)


def test_fee_records_are_read_only_in_django_admin(world, rf):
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
    assert all("Opening balance (migrated)" in e["description"] for e in body["ledger"] if e["kind"] == "payment")
