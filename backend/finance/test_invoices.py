"""Invoice generation, adjustments, voiding, totals and immutability."""
from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError
from django.db import IntegrityError, models, transaction

from school.models import SchoolClass

from .conftest import client_for
from .models import DocumentSequence, ImmutableRowError, Invoice, InvoiceLine, InvoiceQuerySet

D = Decimal
GENERATE = "/api/finance/invoices/generate/"


def lines_of(invoice):
    return [(l.description, l.kind, l.amount) for l in invoice.lines.order_by("id")]


def generate(school, **body):
    return client_for(school.bursar).post(GENERATE, {"term": school.t1.id, **body}, format="json")


# --- generation -------------------------------------------------------------


def test_generate_bills_each_student_their_grade_fee_table(school):
    res = generate(school)
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["created"] == 3 and body["already_invoiced"] == 0
    assert body["created_by_grade"] == {"grade-4": 2, "grade-7": 1}
    assert body["invoice_numbers"] == ["INV-2027-00001", "INV-2027-00002", "INV-2027-00003"]

    amy = Invoice.objects.get(student=school.amy)
    assert (amy.number, amy.grade, amy.school_class, amy.issued_by) == (
        "INV-2027-00001", "grade-4", school.g4_blue, school.bursar)
    assert lines_of(amy) == [("Tuition", "charge", D("18500.00")), ("Activity", "charge", D("1250.50"))]
    assert amy.total == D("19750.50")
    # Both Grade 4 streams pay the same table.
    ben = Invoice.objects.get(student=school.ben)
    assert ben.school_class == school.g4_red and ben.total == D("19750.50")
    assert Invoice.objects.get(student=school.cal).total == D("24000.00")


def test_rerunning_generate_is_a_no_op(school):
    first = generate(school).json()
    before = list(Invoice.objects.order_by("id").values_list("id", "number"))
    lines_before = InvoiceLine.objects.count()

    second = generate(school)
    assert second.status_code == 200
    body = second.json()
    assert body["created"] == 0 and body["already_invoiced"] == 3 and body["invoice_numbers"] == []
    assert body["skipped"] == first["skipped"]
    assert list(Invoice.objects.order_by("id").values_list("id", "number")) == before
    assert InvoiceLine.objects.count() == lines_before
    assert DocumentSequence.objects.get(prefix="INV", year=2027).last_value == 3


def test_students_added_later_are_picked_up_by_the_next_run(school):
    generate(school)
    dee = school.student("S-DEE", school.g4_blue)
    body = generate(school).json()
    assert (body["created"], body["already_invoiced"], body["invoice_numbers"]) == (1, 3, ["INV-2027-00004"])
    assert Invoice.objects.get(student=dee).total == D("19750.50")


def test_generate_skips_and_reports_by_reason_and_grade(school):
    school.student("S-OUT", school.g4_blue, active=False)            # inactive
    school.student("S-NOCLASS")                                       # no class
    school.student("S-OLD", school.g4_2026)                           # last year's class
    g1 = SchoolClass.objects.create(name="Grade 1 Green", grade="grade-1", year=2027)
    school.student("S-G1", g1)                                        # grade with no fee table
    school.student("S-PP1", school.pp1)                               # table has only optional rows
    school.opt_in(school.student("S-PP1B", school.pp1), school.lunch)  # opted in, still no compulsory line

    body = generate(school).json()
    assert body["created"] == 3
    assert body["skipped"] == {"inactive": 1, "no_class": 1, "class_not_in_term_year": 1,
                               "no_fee_table": 1, "no_compulsory_fees": 2}
    assert body["skipped_total"] == 6
    assert body["skipped_by_grade"] == {
        "grade-4": {"inactive": 1, "class_not_in_term_year": 1},
        "unassigned": {"no_class": 1},
        "grade-1": {"no_fee_table": 1},
        "pp1": {"no_compulsory_fees": 2},
    }
    assert {s["name"]: s["reason"] for s in body["skipped_students"]} == {
        "S-OUT": "inactive", "S-NOCLASS": "no_class", "S-OLD": "class_not_in_term_year",
        "S-G1": "no_fee_table", "S-PP1": "no_compulsory_fees", "S-PP1B": "no_compulsory_fees"}
    # Never an empty invoice, and nothing for anyone skipped.
    assert Invoice.objects.count() == 3
    assert not Invoice.objects.filter(lines__isnull=True).exists()


def test_student_with_no_profile_counts_as_no_class(school):
    from django.contrib.auth import get_user_model
    get_user_model().objects.create_user(username="S-BARE", password="pw-not-real-123", role="student")
    assert generate(school).json()["skipped"] == {"no_class": 1}


def test_generate_for_one_student(school):
    body = generate(school, student=school.cal.id).json()
    assert (body["created"], body["invoice_numbers"]) == (1, ["INV-2027-00001"])
    assert list(Invoice.objects.values_list("student", flat=True)) == [school.cal.id]
    again = generate(school, student=school.cal.id).json()
    assert (again["created"], again["already_invoiced"]) == (0, 1)


def test_generate_validates_its_input(school):
    c = client_for(school.bursar)
    assert c.post(GENERATE, {}, format="json").json().keys() == {"term"}
    assert "term" in c.post(GENERATE, {"term": 9999}, format="json").json()
    res = c.post(GENERATE, {"term": school.t1.id, "student": school.teacher.id}, format="json")
    assert res.status_code == 400 and "student" in res.json()
    assert not Invoice.objects.exists()


def test_a_failure_part_way_rolls_back_everything_and_leaves_no_gap(school, monkeypatch):
    generate(school, student=school.amy.id)  # INV-2027-00001 committed
    real_issue = InvoiceQuerySet._issue
    calls = {"n": 0}

    def flaky_issue(self, *args, **kwargs):
        calls["n"] += 1
        if calls["n"] == 2:
            raise IntegrityError("disk full")  # second invoice of the run blows up
        return real_issue(self, *args, **kwargs)

    monkeypatch.setattr(InvoiceQuerySet, "_issue", flaky_issue)
    with pytest.raises(IntegrityError):
        Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    # The first invoice of the failed run (and its number) rolled back with the rest.
    assert list(Invoice.objects.values_list("number", flat=True)) == ["INV-2027-00001"]
    assert DocumentSequence.objects.get(prefix="INV", year=2027).last_value == 1

    monkeypatch.setattr(InvoiceQuerySet, "_issue", real_issue)
    report = Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    assert report["invoice_numbers"] == ["INV-2027-00002", "INV-2027-00003"]


def test_numbering_restarts_in_a_new_year(school):
    generate(school)
    school.fee(school.t_next, "grade-4", school.tuition, "19000.00")
    nxt = SchoolClass.objects.create(name="Grade 5 Blue", grade="grade-4", year=2028)
    school.student("S-NEW", nxt)
    body = client_for(school.bursar).post(GENERATE, {"term": school.t_next.id}, format="json").json()
    assert body["invoice_numbers"] == ["INV-2028-00001"]
    # Students still in 2027 classes are not billed for a 2028 term.
    assert body["skipped"] == {"class_not_in_term_year": 3}


# --- optional items -------------------------------------------------------


def test_optional_items_billed_only_to_students_who_opted_in_at_their_grade_price(school):
    school.opt_in(school.amy, school.lunch)
    school.opt_in(school.cal, school.lunch)
    school.opt_in(school.ben, school.transport)  # no Transport price for Grade 4 this term
    body = generate(school).json()
    assert body["opt_ins_not_priced"] == 1

    amy = Invoice.objects.get(student=school.amy)
    assert lines_of(amy) == [("Tuition", "charge", D("18500.00")), ("Activity", "charge", D("1250.50")),
                             ("Lunch", "charge", D("4200.00"))]
    assert amy.total == D("23950.50")
    assert lines_of(Invoice.objects.get(student=school.ben)) == [
        ("Tuition", "charge", D("18500.00")), ("Activity", "charge", D("1250.50"))]
    cal = Invoice.objects.get(student=school.cal)
    assert lines_of(cal)[-1] == ("Lunch", "charge", D("4800.00"))  # Grade 7 lunch price
    assert cal.total == D("28800.00")


def test_opt_ins_carry_over_to_the_next_term_until_removed(school):
    opt = school.opt_in(school.amy, school.lunch)
    school.fee(school.t2, "grade-4", school.tuition, "18500.00")
    school.fee(school.t2, "grade-4", school.lunch, "4300.00")
    Invoice.objects.generate_for_term(school.t2, issued_by=school.bursar, student=school.amy)
    assert Invoice.objects.get(student=school.amy, term=school.t2).total == D("22800.00")

    client_for(school.bursar).delete(f"/api/finance/fee-options/{opt.id}/")
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar, student=school.amy)
    assert Invoice.objects.get(student=school.amy, term=school.t1).total == D("19750.50")
    # Removing the opt-in did not touch the invoice already issued.
    assert Invoice.objects.get(student=school.amy, term=school.t2).total == D("22800.00")


# --- adjustments, totals ------------------------------------------------------


def lines_url(inv):
    return f"/api/finance/invoices/{inv.id}/lines/"


def test_adjustment_lines_charge_and_discount_with_exact_totals(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    c = client_for(school.bursar)
    res = c.post(lines_url(inv), {"kind": "discount", "amount": "1975.05", "description": "Sibling discount 10%"},
                 format="json")
    assert res.status_code == 201, res.json()
    assert res.json()["total"] == "17775.45"
    res = c.post(lines_url(inv), {"kind": "charge", "amount": "0.10", "description": "Rounding",
                                  "fee_item": school.activity.id}, format="json")
    res = c.post(lines_url(inv), {"kind": "charge", "amount": "0.20", "description": "Rounding"}, format="json")
    body = res.json()
    assert body["total"] == "17775.75"
    assert [(l["kind"], l["amount"], l["signed_amount"]) for l in body["lines"]][-3:] == [
        ("discount", "1975.05", "-1975.05"), ("charge", "0.10", "0.10"), ("charge", "0.20", "0.20")]
    assert body["lines"][-1]["created_by_name"] == "Bea Bursar"

    inv = Invoice.objects.get(pk=inv.pk)
    assert inv.total == D("17775.75") and isinstance(inv.total, Decimal)
    # The database aggregate agrees to the cent.
    assert Invoice.objects.with_totals().get(pk=inv.pk).computed_total == D("17775.75")
    assert {i.pk: i.computed_total for i in Invoice.objects.with_totals()} == {
        i.pk: i.total for i in Invoice.objects.all()}


def test_adjustment_input_is_validated(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    c = client_for(school.bursar)
    cases = [
        ({"kind": "charge", "amount": "0", "description": "x"}, "amount"),
        ({"kind": "charge", "amount": "-5", "description": "x"}, "amount"),
        ({"kind": "charge", "amount": "1.005", "description": "x"}, "amount"),
        ({"kind": "refund", "amount": "5", "description": "x"}, "kind"),
        ({"kind": "charge", "amount": "5", "description": "   "}, "description"),
        ({"amount": "5", "description": "x"}, "kind"),
        ({"kind": "discount", "amount": "19750.51", "description": "too much"}, "amount"),
    ]
    for body, field in cases:
        res = c.post(lines_url(inv), body, format="json")
        assert res.status_code == 400 and field in res.json(), (body, res.json())
    assert inv.lines.count() == 2
    # A discount equal to the whole total is allowed (full bursary).
    assert c.post(lines_url(inv), {"kind": "discount", "amount": "19750.50", "description": "Full bursary"},
                  format="json").json()["total"] == "0.00"


def test_no_lines_on_a_void_invoice(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    inv.void(by=school.bursar, reason="Wrong class")
    res = client_for(school.bursar).post(lines_url(inv), {"kind": "charge", "amount": "5", "description": "x"},
                                         format="json")
    assert res.status_code == 400 and "invoice" in res.json()
    with pytest.raises(ValidationError):
        InvoiceLine.objects.create(invoice=inv, kind="charge", amount=D("5"), description="x", created_by=school.bursar)
    with pytest.raises(ValidationError):
        InvoiceLine.objects.bulk_create([InvoiceLine(invoice=inv, kind="charge", amount=D("5"), description="x",
                                                     created_by=school.bursar)])
    assert inv.lines.count() == 2


# --- voiding --------------------------------------------------------------------


def void_url(inv):
    return f"/api/finance/invoices/{inv.id}/void/"


def test_void_needs_a_reason_and_records_who_and_when(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    c = client_for(school.bursar)
    for body in ({}, {"reason": ""}, {"reason": "   "}):
        res = c.post(void_url(inv), body, format="json")
        assert res.status_code == 400 and res.json() == {"reason": ["Say why this invoice is being voided."]}
    inv.refresh_from_db()
    assert inv.voided_at is None

    res = c.post(void_url(inv), {"reason": "  Wrong stream  "}, format="json")
    assert res.status_code == 200
    body = res.json()
    assert body["voided"] is True and body["void_reason"] == "Wrong stream"
    assert body["voided_by_name"] == "Bea Bursar" and body["voided_at"]
    assert body["total"] == "19750.50"  # the record keeps its lines

    again = c.post(void_url(inv), {"reason": "again"}, format="json")
    assert again.status_code == 400 and "invoice" in again.json()


def test_after_a_void_generate_issues_a_fresh_invoice_with_a_new_number(school):
    generate(school)
    old = Invoice.objects.get(student=school.amy)
    old.void(by=school.bursar, reason="Missed lunch opt-in")
    school.opt_in(school.amy, school.lunch)
    body = generate(school).json()
    assert (body["created"], body["already_invoiced"], body["invoice_numbers"]) == (1, 2, ["INV-2027-00004"])
    new = Invoice.objects.get(student=school.amy, voided_at__isnull=True)
    assert new.number == "INV-2027-00004" and new.total == D("23950.50")
    assert Invoice.objects.filter(student=school.amy).count() == 2


def test_one_open_invoice_per_student_and_term_in_the_database(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    dup = Invoice(student=school.amy, term=school.t1, school_class=school.g4_blue,
                  grade="grade-4", issued_by=school.bursar)
    with pytest.raises(ValidationError, match="already has an invoice"):
        dup.save()
    # Below the app: Django's own bulk_create (bypassing the guarded manager) still hits the
    # database's partial unique constraint.
    dup.number = "INV-2027-09999"
    with pytest.raises(IntegrityError), transaction.atomic():
        models.QuerySet(Invoice).bulk_create([dup])
    assert Invoice.objects.filter(student=school.amy).count() == 1 and inv.pk


# --- immutability -------------------------------------------------------------


def test_invoices_and_lines_cannot_be_edited_or_deleted_through_the_orm(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    line = inv.lines.first()

    inv.grade = "grade-7"
    with pytest.raises(ImmutableRowError):
        inv.save()
    with pytest.raises(ImmutableRowError):
        Invoice.objects.get(pk=inv.pk).delete()
    with pytest.raises(ImmutableRowError):
        Invoice.objects.filter(pk=inv.pk).update(grade="grade-7")
    with pytest.raises(ImmutableRowError):
        Invoice.objects.all().delete()

    line.amount = D("1.00")
    with pytest.raises(ImmutableRowError):
        line.save()
    with pytest.raises(ImmutableRowError):
        line.delete()
    with pytest.raises(ImmutableRowError):
        InvoiceLine.objects.filter(pk=line.pk).update(amount=D("1.00"))
    with pytest.raises(ImmutableRowError):
        InvoiceLine.objects.all().delete()

    # A void cannot be undone by saving.
    inv = Invoice.objects.get(pk=inv.pk)
    inv.void(by=school.bursar, reason="test")
    inv.voided_at = inv.voided_by = None
    inv.void_reason = ""
    with pytest.raises(ImmutableRowError):
        inv.save()

    fresh = Invoice.objects.get(pk=inv.pk)
    assert fresh.grade == "grade-4" and fresh.total == D("19750.50") and fresh.is_void


def test_invoice_routes_offer_no_edit_or_delete(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    c = client_for(school.bursar)
    url = f"/api/finance/invoices/{inv.id}/"
    assert c.put(url, {}, format="json").status_code == 405
    assert c.patch(url, {"grade": "grade-7"}, format="json").status_code == 405
    assert c.delete(url).status_code == 405
    assert c.post("/api/finance/invoices/", {}, format="json").status_code == 405
    assert c.get(lines_url(inv)).status_code == 405
    assert Invoice.objects.get(pk=inv.pk).grade == "grade-4"


# --- reading -----------------------------------------------------------------------


def test_invoice_response_shape(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    body = client_for(school.bursar).get(f"/api/finance/invoices/{inv.id}/").json()
    assert body["number"] == "INV-2027-00001"
    assert body["student"] == {"id": school.amy.id, "name": "Amy", "username": "S-AMY"}
    assert body["school_class"] == {"id": school.g4_blue.id, "name": "Grade 4 Blue"}
    assert (body["grade"], body["grade_label"]) == ("grade-4", "Grade 4")
    assert body["term"] == {"id": school.t1.id, "label": "Term 1 2027", "year": 2027}
    assert body["total"] == "19750.50"
    assert [l["amount"] for l in body["lines"]] == ["18500.00", "1250.50"]
    assert (body["voided"], body["voided_at"], body["voided_by_name"], body["void_reason"]) == (False, None, None, "")
    assert body["issued_by_name"] == "Bea Bursar"


def test_invoice_filters(school):
    generate(school)
    Invoice.objects.get(student=school.ben).void(by=school.bursar, reason="test")
    c = client_for(school.bursar)

    def numbers(query):
        res = c.get(f"/api/finance/invoices/?{query}")
        assert res.status_code == 200, res.json()
        return sorted(i["number"] for i in res.json())

    assert numbers("") == ["INV-2027-00001", "INV-2027-00002", "INV-2027-00003"]
    assert numbers(f"term={school.t1.id}") == ["INV-2027-00001", "INV-2027-00002", "INV-2027-00003"]
    assert numbers(f"term={school.t2.id}") == []
    assert numbers("grade=grade-4") == ["INV-2027-00001", "INV-2027-00002"]
    assert numbers(f"student={school.cal.id}") == ["INV-2027-00003"]
    assert numbers(f"school_class={school.g4_red.id}") == ["INV-2027-00002"]
    assert numbers("voided=true") == ["INV-2027-00002"]
    assert numbers("voided=false&grade=grade-4") == ["INV-2027-00001"]
    for bad in ("term=abc", "grade=grade-99", "voided=maybe", "student=-1"):
        res = c.get(f"/api/finance/invoices/?{bad}")
        assert res.status_code == 400 and bad.split("=")[0] in res.json()
