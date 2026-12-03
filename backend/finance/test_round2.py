"""Regressions from the item 2 critic round 1, and ideas grafted from the losing variant.

Each test here failed (or did not exist) on the winning variant as first built.
"""
from decimal import Decimal

import pytest

from school.models import SchoolClass

from .conftest import client_for
from django.core.exceptions import ValidationError

from .models import DocumentSequence, ImmutableRowError, Invoice, InvoiceLine

D = Decimal
GENERATE = "/api/finance/invoices/generate/"


def generate(school, **body):
    return client_for(school.bursar).post(GENERATE, {"term": school.t1.id, **body}, format="json")


# --- an open invoice is "already invoiced", whatever happened to the student since ---------


@pytest.mark.parametrize("change", ["deactivated", "left_class", "moved_to_other_year"])
def test_student_with_an_open_invoice_is_counted_as_already_invoiced(school, change):
    generate(school)
    amy = school.amy
    if change == "deactivated":
        amy.is_active = False
        amy.save(update_fields=["is_active"])
    elif change == "left_class":
        amy.student_profile.school_class = None
        amy.student_profile.save(update_fields=["school_class"])
    else:
        amy.student_profile.school_class = school.g4_2026
        amy.student_profile.save(update_fields=["school_class"])

    body = generate(school).json()
    assert body["created"] == 0
    assert body["already_invoiced"] == 3
    assert body["skipped"] == {}
    assert all(s["id"] != amy.id for s in body["skipped_students"])


def test_after_a_void_the_same_student_is_skipped_for_their_new_reason(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    client_for(school.bursar).post(f"/api/finance/invoices/{inv.id}/void/", {"reason": "Left school"}, format="json")
    school.amy.is_active = False
    school.amy.save(update_fields=["is_active"])
    body = generate(school).json()
    assert body["created"] == 0 and body["already_invoiced"] == 2
    assert body["skipped"] == {"inactive": 1}


# --- ids must be whole numbers ---------------------------------------------------------


@pytest.mark.parametrize("bad", [1.5, True, "1.5", "abc", "", " 1", "١"])
def test_generate_rejects_ids_that_are_not_whole_numbers(school, bad):
    res = client_for(school.bursar).post(GENERATE, {"term": bad}, format="json")
    assert res.status_code == 400 and "term" in res.json()
    assert not Invoice.objects.exists()


def test_generate_accepts_an_id_sent_as_digits(school):
    res = client_for(school.bursar).post(GENERATE, {"term": str(school.t1.id)}, format="json")
    assert res.status_code == 201 and res.json()["created"] == 3


@pytest.mark.parametrize("field", ["from_term", "to_term"])
def test_copy_rejects_fractional_ids(school, field):
    # Each field gets ITS OWN term id + 0.5, so rounding would land on a valid, different term
    # (from t1 -> t2 copy), not on the "same term" error.
    body = {"from_term": school.t1.id, "to_term": school.t2.id}
    body[field] = body[field] + 0.5
    res = client_for(school.bursar).post("/api/finance/fee-structures/copy/", body, format="json")
    assert res.status_code == 400
    assert res.json() == {field: ["Send the id as a whole number."]}


def test_fee_rows_and_opt_ins_reject_fractional_ids(school):
    c = client_for(school.bursar)
    res = c.post("/api/finance/fee-structures/", {"term": school.t2.id + 0.5, "grade": "grade-4",
                                                  "fee_item": school.tuition.id, "amount": "100.00"}, format="json")
    assert res.status_code == 400 and "term" in res.json()
    res = c.post("/api/finance/fee-options/", {"student": school.amy.id + 0.5, "fee_item": school.lunch.id},
                 format="json")
    assert res.status_code == 400 and "student" in res.json()


# --- copy from a term with no fees says so -------------------------------------------------


def test_copy_from_a_term_with_no_fees_is_a_400_not_a_silent_200(school):
    res = client_for(school.bursar).post("/api/finance/fee-structures/copy/",
                                         {"from_term": school.t2.id, "to_term": school.t_next.id}, format="json")
    assert res.status_code == 400
    assert "no fees set" in res.json()["from_term"][0]


# --- invoice response breaks the total down --------------------------------------------------


def test_invoice_shows_charges_discounts_and_total(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    c = client_for(school.bursar)
    c.post(f"/api/finance/invoices/{inv.id}/lines/", {"kind": "discount", "amount": "0.10",
                                                     "description": "Sibling discount"}, format="json")
    c.post(f"/api/finance/invoices/{inv.id}/lines/", {"kind": "discount", "amount": "0.20",
                                                     "description": "Rounding"}, format="json")
    body = c.get(f"/api/finance/invoices/{inv.id}/").json()
    assert (body["charges"], body["discounts"], body["total"]) == ("19750.50", "0.30", "19750.20")


# --- numbering order and gaps ------------------------------------------------------------------


def test_invoice_numbers_follow_school_order_grade_then_class_then_admission_no(school):
    school.fee(school.t1, "pp1", school.tuition, "9000.00")
    pp1_kid = school.student("S-ZED", school.pp1)          # PP1 comes before Grade 4 despite the name
    red_first = school.student("S-AAA", school.g4_red)     # Grade 4 Red comes after Grade 4 Blue
    generate(school)
    by_number = list(Invoice.objects.order_by("number").values_list("student__username", flat=True))
    assert by_number == [pp1_kid.username, "S-AMY", red_first.username, "S-BEN", "S-CAL"]


def test_voiding_never_frees_a_number(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    client_for(school.bursar).post(f"/api/finance/invoices/{inv.id}/void/", {"reason": "Wrong class"}, format="json")
    generate(school)
    numbers = sorted(Invoice.objects.values_list("number", flat=True))
    assert numbers == ["INV-2027-00001", "INV-2027-00002", "INV-2027-00003", "INV-2027-00004"]
    assert Invoice.objects.get(student=school.amy, voided_at__isnull=True).number == "INV-2027-00004"
    assert DocumentSequence.objects.get(prefix="INV", year=2027).last_value == 4


# --- critic round 2 ---------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/finance/invoices/", "/api/finance/fee-structures/", "/api/finance/fee-options/"])
@pytest.mark.parametrize("value", ["²", "१", "１", "1.0", "-1"])
def test_id_filters_never_500_and_never_accept_non_ascii_digits(school, path, value):
    param = "student" if path.endswith("fee-options/") else "term"
    res = client_for(school.bursar).get(path, {param: value})
    assert res.status_code == 400, res.content
    assert param in res.json()


def test_hand_picked_invoice_numbers_are_refused(school):
    inv = Invoice(number="INV-2027-00999", student=school.amy, term=school.t1, school_class=school.g4_blue,
                  grade="grade-4", issued_by=school.bursar)
    with pytest.raises(ValidationError, match="assigned automatically"):
        inv.save()
    assert not Invoice.objects.exists()
    assert not DocumentSequence.objects.exists()


def test_invoices_cannot_be_bulk_created(school):
    inv = Invoice(student=school.amy, term=school.t1, school_class=school.g4_blue,
                  grade="grade-4", issued_by=school.bursar)
    with pytest.raises(ImmutableRowError):
        Invoice.objects.bulk_create([inv])
    assert not Invoice.objects.exists()


def test_an_invalid_invoice_does_not_burn_a_number(school):
    bad = Invoice(student=school.amy, term=school.t1, school_class=school.g4_blue,
                  grade="grade-7", issued_by=school.bursar)  # grade doesn't match the class
    with pytest.raises(ValidationError):
        bad.save()
    generate(school)
    assert sorted(Invoice.objects.values_list("number", flat=True))[0] == "INV-2027-00001"


def test_a_discount_saved_directly_can_never_push_a_total_below_zero(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)  # total 19750.50
    over = InvoiceLine(invoice=inv, kind="discount", amount=D("19750.51"), description="Too much",
                       created_by=school.bursar)
    with pytest.raises(ValidationError, match="more than this invoice's total"):
        over.save()
    InvoiceLine(invoice=inv, kind="discount", amount=D("19750.50"), description="Full bursary",
                created_by=school.bursar).save()
    inv.refresh_from_db()
    assert inv.total == D("0.00")
    with pytest.raises(ValidationError, match="more than this invoice's total"):
        InvoiceLine(invoice=inv, kind="discount", amount=D("0.01"), description="One cent more",
                    created_by=school.bursar).save()


def test_discounts_cannot_be_bulk_created(school):
    generate(school)
    inv = Invoice.objects.get(student=school.amy)
    with pytest.raises(ValidationError, match="one at a time"):
        InvoiceLine.objects.bulk_create([InvoiceLine(invoice=inv, kind="discount", amount=D("1.00"),
                                                     description="Bulk", created_by=school.bursar)])
    assert not inv.lines.filter(kind="discount").exists()
