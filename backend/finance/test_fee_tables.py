"""Fee items, per-grade fee tables (lock, unlock, copy) and per-student opt-ins."""
from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError

from .conftest import client_for
from .models import FeeItem, FeeStructure, Invoice, StudentFeeOption

D = Decimal
FS = "/api/finance/fee-structures/"
COPY = "/api/finance/fee-structures/copy/"


def table(term, grade=None):
    qs = FeeStructure.objects.filter(term=term)
    if grade:
        qs = qs.filter(grade=grade)
    return sorted((r.grade, r.fee_item.name, r.amount) for r in qs.select_related("fee_item"))


def row(school, term, grade, item):
    return FeeStructure.objects.get(term=term, grade=grade, fee_item=item)


# --- fee table CRUD ----------------------------------------------------------------


def test_bursar_sets_up_a_grade_fee_table(school):
    c = client_for(school.bursar)
    res = c.post(FS, {"term": school.t2.id, "grade": "grade-4", "fee_item": school.tuition.id, "amount": "18750.25"},
                 format="json")
    assert res.status_code == 201, res.json()
    body = res.json()
    assert (body["amount"], body["grade_label"], body["fee_item_name"], body["locked"]) == (
        "18750.25", "Grade 4", "Tuition", False)
    assert row(school, school.t2, "grade-4", school.tuition).amount == D("18750.25")

    listed = c.get(f"{FS}?term={school.t1.id}&grade=grade-4").json()
    assert [(r["fee_item_name"], r["amount"], r["is_optional"]) for r in listed] == [
        ("Tuition", "18500.00", False), ("Activity", "1250.50", False), ("Lunch", "4200.00", True)]
    assert c.get(f"{FS}?grade=nonsense").status_code == 400


@pytest.mark.parametrize("amount", ["0", "0.00", "-1", "1.001", "abc", "10000000000.00"])
def test_fee_amounts_must_be_positive_money(school, amount):
    res = client_for(school.bursar).post(
        FS, {"term": school.t2.id, "grade": "grade-4", "fee_item": school.tuition.id, "amount": amount}, format="json")
    assert res.status_code == 400 and "amount" in res.json()
    assert not FeeStructure.objects.filter(term=school.t2).exists()


def test_one_row_per_term_grade_item(school):
    res = client_for(school.bursar).post(
        FS, {"term": school.t1.id, "grade": "pp1", "fee_item": school.lunch.id, "amount": "1"}, format="json")
    assert res.status_code == 400
    assert row(school, school.t1, "pp1", school.lunch).amount == D("3000.00")


def test_inactive_items_cannot_be_added_to_a_fee_table(school):
    school.activity.is_active = False
    school.activity.save()
    res = client_for(school.bursar).post(
        FS, {"term": school.t2.id, "grade": "grade-4", "fee_item": school.activity.id, "amount": "5"}, format="json")
    assert res.status_code == 400 and "fee_item" in res.json()


# --- the lock -------------------------------------------------------------------


LOCKED = "fee table for Term 1 2027 is locked"


def test_issuing_an_invoice_locks_that_grade_fee_table_on_every_route(school):
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar, student=school.amy)  # Grade 4 only
    c = client_for(school.bursar)
    tuition = row(school, school.t1, "grade-4", school.tuition)
    before = table(school.t1)

    attempts = [
        c.post(FS, {"term": school.t1.id, "grade": "grade-4", "fee_item": school.transport.id, "amount": "900"},
               format="json"),
        c.patch(f"{FS}{tuition.id}/", {"amount": "1.00"}, format="json"),
        c.put(f"{FS}{tuition.id}/", {"term": school.t1.id, "grade": "grade-4", "fee_item": school.tuition.id,
                                     "amount": "1.00"}, format="json"),
        c.delete(f"{FS}{tuition.id}/"),
        # Moving a row out of the locked grade, or into it, is refused too.
        c.patch(f"{FS}{tuition.id}/", {"grade": "grade-5"}, format="json"),
        c.patch(f"{FS}{row(school, school.t1, 'pp1', school.lunch).id}/", {"grade": "grade-4", "fee_item":
                                                                           school.transport.id}, format="json"),
    ]
    for res in attempts:
        assert res.status_code == 400, res.json()
        assert list(res.json()) == ["grade"]
        assert LOCKED in res.json()["grade"][0] and "Grade 4" in res.json()["grade"][0]
    assert table(school.t1) == before

    # The rest of the term is not locked: Grade 7 has no invoice yet.
    g7 = row(school, school.t1, "grade-7", school.tuition)
    res = c.patch(f"{FS}{g7.id}/", {"amount": "24100.00"}, format="json")
    assert res.status_code == 200 and res.json()["locked"] is False
    assert c.get(f"{FS}{tuition.id}/").json()["locked"] is True


def test_the_lock_holds_below_the_api(school):
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    r = row(school, school.t1, "grade-4", school.tuition)
    r.amount = D("1.00")
    for attempt in (
        r.save,
        r.delete,
        lambda: FeeStructure.objects.filter(pk=r.pk).update(amount=D("1.00")),
        lambda: FeeStructure.objects.filter(term=school.t1).delete(),
        lambda: FeeStructure.objects.create(term=school.t1, grade="grade-4", fee_item=school.transport, amount=D(1)),
        lambda: FeeStructure.objects.bulk_create(
            [FeeStructure(term=school.t1, grade="grade-7", fee_item=school.transport, amount=D(1))]),
        lambda: row(school, school.t1, "pp1", school.lunch).__class__.objects.filter(grade="pp1").update(grade="grade-4"),
    ):
        with pytest.raises(ValidationError):
            attempt()
    assert row(school, school.t1, "grade-4", school.tuition).amount == D("18500.00")
    assert FeeStructure.objects.filter(term=school.t1).count() == 6


def test_voiding_every_invoice_of_the_grade_unlocks_it(school):
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    c = client_for(school.bursar)
    tuition = row(school, school.t1, "grade-4", school.tuition)
    url = f"{FS}{tuition.id}/"

    c.post(f"/api/finance/invoices/{Invoice.objects.get(student=school.amy).id}/void/", {"reason": "fee typo"},
           format="json")
    assert c.patch(url, {"amount": "18000.00"}, format="json").status_code == 400  # Ben's invoice still open

    c.post(f"/api/finance/invoices/{Invoice.objects.get(student=school.ben).id}/void/", {"reason": "fee typo"},
           format="json")
    res = c.patch(url, {"amount": "18000.00"}, format="json")
    assert res.status_code == 200 and res.json()["locked"] is False
    assert FeeStructure.objects.locked_for(school.t1, "grade-4") is False
    assert FeeStructure.objects.locked_grades(school.t1) == {"grade-7"}

    # Re-issuing uses the corrected price and locks the table again.
    report = Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    assert report["invoice_numbers"] == ["INV-2027-00004", "INV-2027-00005"]
    assert Invoice.objects.get(student=school.amy, voided_at__isnull=True).total == D("19250.50")
    assert c.patch(url, {"amount": "1.00"}, format="json").status_code == 400


# --- copy-from ------------------------------------------------------------------------


def test_copy_fills_empty_grades_and_reports(school):
    res = client_for(school.bursar).post(COPY, {"from_term": school.t1.id, "to_term": school.t2.id}, format="json")
    assert res.status_code == 201
    assert res.json() == {"from_term": school.t1.id, "to_term": school.t2.id, "rows_copied": 6,
                          "copied": {"pp1": 1, "grade-4": 3, "grade-7": 2}, "skipped": {},
                          "skipped_inactive_items": {}}
    assert table(school.t2) == table(school.t1)


def test_copy_never_overwrites_and_never_touches_locked_grades(school):
    # Term 2 already has a Grade 7 table (different price) and an issued Grade 4 table.
    school.fee(school.t2, "grade-7", school.tuition, "25000.00")
    school.fee(school.t2, "grade-4", school.tuition, "19000.00")
    Invoice.objects.generate_for_term(school.t2, issued_by=school.bursar, student=school.amy)
    school.activity.is_active = False
    school.activity.save()

    res = client_for(school.bursar).post(COPY, {"from_term": school.t1.id, "to_term": school.t2.id}, format="json")
    assert res.status_code == 201
    assert res.json() == {"from_term": school.t1.id, "to_term": school.t2.id, "rows_copied": 1,
                          "copied": {"pp1": 1}, "skipped": {"grade-4": "locked", "grade-7": "already_has_fees"},
                          "skipped_inactive_items": {}}
    assert table(school.t2) == [("grade-4", "Tuition", D("19000.00")), ("grade-7", "Tuition", D("25000.00")),
                                ("pp1", "Lunch", D("3000.00"))]

    # Running it again changes nothing.
    again = client_for(school.bursar).post(COPY, {"from_term": school.t1.id, "to_term": school.t2.id}, format="json")
    assert again.status_code == 200 and again.json()["rows_copied"] == 0
    assert again.json()["skipped"] == {"pp1": "already_has_fees", "grade-4": "locked", "grade-7": "already_has_fees"}


def test_copy_leaves_out_inactive_items(school):
    school.activity.is_active = False
    school.activity.save()
    body = client_for(school.bursar).post(COPY, {"from_term": school.t1.id, "to_term": school.t2.id},
                                          format="json").json()
    assert body["copied"] == {"pp1": 1, "grade-4": 2, "grade-7": 2}
    assert body["skipped_inactive_items"] == {"grade-4": ["Activity"]}


def test_copy_input_is_validated(school):
    c = client_for(school.bursar)
    res = c.post(COPY, {"from_term": school.t1.id, "to_term": school.t1.id}, format="json")
    assert res.status_code == 400 and "to_term" in res.json()
    assert c.post(COPY, {"from_term": school.t1.id}, format="json").json().keys() == {"to_term"}
    assert FeeStructure.objects.filter(term=school.t1).count() == 6


# --- fee items -------------------------------------------------------------------------


def test_fee_item_names_are_unique_ignoring_case(school):
    res = client_for(school.bursar).post("/api/finance/fee-items/", {"name": "  tUITION "}, format="json")
    assert res.status_code == 400 and list(res.json()) == ["name"]
    res = client_for(school.bursar).post("/api/finance/fee-items/", {"name": " Swimming club ", "is_optional": True},
                                         format="json")
    assert res.status_code == 201 and res.json()["name"] == "Swimming club"


def test_used_fee_items_cannot_be_deleted_or_flip_optional(school):
    c = client_for(school.bursar)
    res = c.delete(f"/api/finance/fee-items/{school.tuition.id}/")
    assert res.status_code == 400 and "name" in res.json()
    res = c.patch(f"/api/finance/fee-items/{school.lunch.id}/", {"is_optional": False}, format="json")
    assert res.status_code == 400 and "is_optional" in res.json()
    assert FeeItem.objects.get(pk=school.lunch.pk).is_optional is True
    # Renaming or deactivating is fine; an unused item can be deleted.
    assert c.patch(f"/api/finance/fee-items/{school.tuition.id}/", {"is_active": False}, format="json").status_code == 200
    spare = FeeItem.objects.create(name="Spare")
    assert c.delete(f"/api/finance/fee-items/{spare.id}/").status_code == 204


# --- opt-ins -------------------------------------------------------------------------


def test_opt_ins_only_for_optional_items_and_students(school):
    c = client_for(school.bursar)
    url = "/api/finance/fee-options/"
    res = c.post(url, {"student": school.amy.id, "fee_item": school.lunch.id}, format="json")
    assert res.status_code == 201
    assert (res.json()["student_name"], res.json()["fee_item_name"], res.json()["created_by_name"]) == (
        "Amy", "Lunch", "Bea Bursar")
    assert c.post(url, {"student": school.amy.id, "fee_item": school.lunch.id}, format="json").status_code == 400
    res = c.post(url, {"student": school.amy.id, "fee_item": school.tuition.id}, format="json")
    assert res.status_code == 400 and "fee_item" in res.json()
    res = c.post(url, {"student": school.teacher.id, "fee_item": school.lunch.id}, format="json")
    assert res.status_code == 400 and "student" in res.json()
    assert [o["fee_item_name"] for o in c.get(f"{url}?student={school.amy.id}").json()] == ["Lunch"]
    assert c.get(f"{url}?student={school.ben.id}").json() == []
    assert StudentFeeOption.objects.count() == 1
    with pytest.raises(ValidationError):
        StudentFeeOption.objects.create(student=school.ben, fee_item=school.tuition)
