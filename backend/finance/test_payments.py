"""Payments and receipts: model rules, the payments API, voiding, idempotency, concurrency.

Rules live on the model (finance/models.py Payment), so most are tested there first and
then once through the API to prove the 400 carries the message.
"""
import threading
from datetime import timedelta
from decimal import Decimal as D

import pytest
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, connections, transaction
from django.utils import timezone

from .conftest import client_for
from .models import DocumentSequence, ImmutableRowError, Invoice, Payment

API = "/api/finance/payments/"


@pytest.fixture
def billed(school):
    """Amy (Grade 4): Term 1 invoice of 19,750.50 (tuition 18,500 + activity 1,250.50)."""
    Invoice.objects.generate_for_term(school.t1, issued_by=school.bursar)
    school.amy_t1 = Invoice.objects.get(student=school.amy, term=school.t1)
    return school


def pay(school, student=None, amount="1000.00", method="cash", reference="", **kw):
    return Payment.objects.create(student=student or school.amy, amount=D(amount), method=method,
                                  reference=reference, received_by=school.bursar, **kw)


def post(school, user=None, headers=None, **data):
    body = {"student": school.amy.pk, "amount": "1000.00", "method": "cash", **data}
    return client_for(user or school.bursar).post(API, body, format="json", headers=headers or {})


# ---------------------------------------------------------------- numbering


@pytest.mark.django_db
def test_receipt_numbers_are_gapless_per_year_of_paid_on(school):
    today = timezone.localdate()
    a = pay(school)
    b = pay(school, paid_on=today.replace(year=today.year - 1, month=12, day=31))
    c = pay(school)
    assert a.receipt_number == f"RCT-{today.year}-00001"
    assert b.receipt_number == f"RCT-{today.year - 1}-00001"
    assert c.receipt_number == f"RCT-{today.year}-00002"


@pytest.mark.django_db
def test_a_refused_payment_does_not_burn_a_receipt_number(school):
    pay(school, method="mpesa", reference="QGH7XK2L9P")
    with pytest.raises(ValidationError):
        pay(school, method="mpesa", reference="QGH7XK2L9P")  # duplicate
    with pytest.raises(ValidationError):
        pay(school, amount="0.00")
    assert pay(school).receipt_number.endswith("-00002")


@pytest.mark.django_db
def test_a_failed_insert_after_numbering_rolls_the_number_back(school, monkeypatch):
    # Simulate a crash between allocating the number and the INSERT: the number comes back.
    original = Payment.save_base

    def boom(self, *a, **k):
        raise IntegrityError("simulated")

    monkeypatch.setattr(Payment, "save_base", boom)
    with pytest.raises(IntegrityError):
        pay(school)
    monkeypatch.setattr(Payment, "save_base", original)
    assert pay(school).receipt_number.endswith("-00001")
    assert DocumentSequence.objects.get(prefix="RCT").last_value == 1


@pytest.mark.django_db
def test_a_hand_picked_receipt_number_is_refused(school):
    with pytest.raises(ValidationError, match="assigned automatically"):
        Payment.objects.create(student=school.amy, amount=D("5"), method="cash", received_by=school.bursar,
                               receipt_number="RCT-2027-99999")


# ---------------------------------------------------------------- references


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["mpesa", "bank", "cheque"])
def test_reference_is_required_except_for_cash(school, method):
    with pytest.raises(ValidationError) as e:
        pay(school, method=method, reference="   ")
    assert "reference" in e.value.message_dict
    assert pay(school, method="cash").reference == ""


@pytest.mark.django_db
@pytest.mark.parametrize("raw, stored", [
    ("QGH7XK2L9P", "QGH7XK2L9P"),
    ("  qgh7xk2l9p ", "QGH7XK2L9P"),
    ("QGH7 XK2L 9P", "QGH7XK2L9P"),
    ("qgh7\txk2l9p", "QGH7XK2L9P"),
])
def test_mpesa_codes_are_normalised(school, raw, stored):
    assert pay(school, method="mpesa", reference=raw).reference == stored


@pytest.mark.django_db
@pytest.mark.parametrize("bad", ["QGH7XK2L9", "QGH7XK2L9PP", "QGH7-XK2L9", "QGH7XK2L9É"])
def test_malformed_mpesa_codes_are_refused(school, bad):
    with pytest.raises(ValidationError, match="10 letters and digits"):
        pay(school, method="mpesa", reference=bad)


@pytest.mark.django_db
@pytest.mark.parametrize("method, first, again", [
    ("mpesa", "QGH7XK2L9P", "qgh7xk2l9p"),
    ("mpesa", "QGH7XK2L9P", " QGH7 XK2L9P "),
    ("bank", "FT24123ABC", "ft24123abc"),
    ("bank", "FT 24123 ABC", "FT24123ABC"),
])
def test_duplicate_references_are_refused_whatever_the_case_or_spacing(school, method, first, again):
    original = pay(school, method=method, reference=first)
    with pytest.raises(ValidationError) as e:
        pay(school, student=school.ben, method=method, reference=again)
    assert original.receipt_number in e.value.message_dict["reference"][0]


@pytest.mark.django_db
def test_same_reference_under_a_different_method_or_on_cheques_is_allowed(school):
    pay(school, method="mpesa", reference="QGH7XK2L9P")
    pay(school, method="bank", reference="QGH7XK2L9P")  # a bank slip that happens to match
    pay(school, method="cheque", reference="000123")
    pay(school, student=school.ben, method="cheque", reference="000123")  # another bank's cheque book
    assert Payment.objects.count() == 4


@pytest.mark.django_db
def test_a_voided_reference_can_be_entered_again(school):
    first = pay(school, method="mpesa", reference="QGH7XK2L9P")
    first.void(by=school.bursar, reason="Entered against the wrong student")
    again = pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P")
    assert again.receipt_number != first.receipt_number
    with pytest.raises(ValidationError):
        pay(school, method="mpesa", reference="QGH7XK2L9P")  # but only once while open


@pytest.mark.django_db
def test_database_enforces_the_duplicate_guard_too(school):
    """Even past Payment.clean (raw ORM insert), the partial unique index refuses it."""
    first = pay(school, method="mpesa", reference="QGH7XK2L9P")
    clone = Payment(student=school.ben, amount=D("5"), method="mpesa", reference="QGH7XK2L9P",
                    received_by=school.bursar, receipt_number="RCT-X-1", paid_on=first.paid_on)
    with pytest.raises(IntegrityError), transaction.atomic():
        clone.save_base(raw=True)


# ---------------------------------------------------------------- other model rules


@pytest.mark.django_db
def test_opening_balance_cannot_be_created_outside_the_migration(school):
    with pytest.raises(ValidationError, match="fee-record migration"):
        pay(school, method="opening_balance")


@pytest.mark.django_db
def test_future_dates_are_refused_today_is_the_default(school):
    tomorrow = timezone.localdate() + timedelta(days=1)
    with pytest.raises(ValidationError, match="in the future"):
        pay(school, paid_on=tomorrow)
    assert pay(school).paid_on == timezone.localdate()


@pytest.mark.django_db
@pytest.mark.parametrize("amount", ["0.00", "-5.00", "0.001", "12345678901.00"])
def test_bad_amounts_are_refused(school, amount):
    with pytest.raises(ValidationError):
        pay(school, amount=amount)


@pytest.mark.django_db
def test_only_students_can_pay(school):
    with pytest.raises(ValidationError, match="only be recorded for students"):
        pay(school, student=school.teacher)


@pytest.mark.django_db
def test_payments_are_immutable_after_posting(school):
    p = pay(school, amount="2500.00")
    p.amount = D("25000.00")
    with pytest.raises(ImmutableRowError):
        p.save()
    with pytest.raises(ImmutableRowError):
        p.delete()
    with pytest.raises(ImmutableRowError):
        Payment.objects.filter(pk=p.pk).update(amount=D("1"))
    with pytest.raises(ImmutableRowError):
        Payment.objects.filter(pk=p.pk).delete()
    with pytest.raises(ImmutableRowError):
        Payment.objects.bulk_create([Payment(student=school.amy, amount=D("1"), method="cash",
                                             received_by=school.bursar)])
    p.refresh_from_db()
    assert p.amount == D("2500.00")


@pytest.mark.django_db
def test_void_needs_a_reason_and_happens_once(school):
    p = pay(school)
    with pytest.raises(ValidationError, match="why"):
        p.void(by=school.bursar, reason="   ")
    p.void(by=school.bursar, reason=" Duplicate entry ")
    assert p.is_void and p.void_reason == "Duplicate entry" and p.voided_by == school.bursar
    with pytest.raises(ValidationError, match="already void"):
        p.void(by=school.bursar, reason="again")
    # Voiding is the only change: the void fields cannot be rewritten through save() either.
    p.void_reason = "something else"
    with pytest.raises(ImmutableRowError):
        p.save()


# ---------------------------------------------------------------- API


def test_bursar_records_a_payment_and_sees_what_it_paid(billed):
    res = post(billed, amount="5000.00", method="mpesa", reference="qgh7 xk2l9p", note=" Paid by mother ")
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["receipt_number"].startswith("RCT-")
    assert body["student"] == {"id": billed.amy.pk, "name": "Amy", "username": "S-AMY"}
    assert body["reference"] == "QGH7XK2L9P" and body["note"] == "Paid by mother"
    assert body["received_by_name"] == "Bea Bursar" and body["paid_on"] == str(timezone.localdate())
    assert body["allocation"] == {"applied": [{
        "invoice": billed.amy_t1.pk, "invoice_number": billed.amy_t1.number,
        "term": {"id": billed.t1.pk, "label": "Term 1 2027"}, "amount": "5000.00"}], "credit": "0.00"}


def test_overpayment_shows_as_credit_on_the_receipt(billed):
    res = post(billed, amount="20000.00")
    assert res.json()["allocation"]["applied"][0]["amount"] == "19750.50"
    assert res.json()["allocation"]["credit"] == "249.50"


@pytest.mark.parametrize("data, field", [
    ({"amount": "0"}, "amount"),
    ({"amount": "-100"}, "amount"),
    ({"amount": "99999999999.00"}, "amount"),
    ({"amount": "12.345"}, "amount"),
    ({"amount": "abc"}, "amount"),
    ({"method": "opening_balance"}, "method"),
    ({"method": "bitcoin"}, "method"),
    ({"method": "mpesa", "reference": ""}, "reference"),
    ({"method": "cheque"}, "reference"),
    ({"paid_on": "2999-01-01"}, "paid_on"),
    ({"paid_on": "yesterday"}, "paid_on"),
    ({"paid_on": "1027-03-01"}, "paid_on"),
    ({"student": 999999}, "student"),
    ({"student": True}, "student"),
])
def test_bad_payment_input_is_a_400_naming_the_field(billed, data, field):
    res = post(billed, **data)
    assert res.status_code == 400, res.json()
    assert field in res.json()
    assert not Payment.objects.exists()


def test_cannot_record_a_payment_for_a_non_student(billed):
    res = post(billed, student=billed.teacher.pk)
    assert res.status_code == 400 and "student" in res.json()


def test_duplicate_reference_via_api_names_the_earlier_receipt(billed):
    first = post(billed, method="bank", reference="FT24123ABC").json()
    res = post(billed, student=billed.ben.pk, method="bank", reference=" ft24123abc ")
    assert res.status_code == 400
    assert first["receipt_number"] in res.json()["reference"][0]


def test_payments_cannot_be_edited_or_deleted_via_api(billed):
    p = post(billed).json()
    c = client_for(billed.bursar)
    assert c.patch(f"{API}{p['id']}/", {"amount": "1.00"}, format="json").status_code == 405
    assert c.put(f"{API}{p['id']}/", {"amount": "1.00"}, format="json").status_code == 405
    assert c.delete(f"{API}{p['id']}/").status_code == 405
    assert Payment.objects.get().amount == D("1000.00")


def test_void_via_api(billed):
    p = post(billed, amount="5000.00").json()
    c = client_for(billed.bursar)
    assert c.post(f"{API}{p['id']}/void/", {"reason": ""}, format="json").status_code == 400
    res = c.post(f"{API}{p['id']}/void/", {"reason": "Wrong student"}, format="json")
    assert res.status_code == 200
    body = res.json()
    assert body["voided"] and body["void_reason"] == "Wrong student" and body["voided_by_name"] == "Bea Bursar"
    assert body["allocation"] == {"applied": [], "credit": "0.00"}
    again = c.post(f"{API}{p['id']}/void/", {"reason": "Again"}, format="json")
    assert again.status_code == 400 and "already void" in again.json()["payment"][0]


def test_list_filters(billed):
    today = timezone.localdate()
    a = pay(billed, amount="100.00", paid_on=today - timedelta(days=10))
    b = pay(billed, student=billed.ben, amount="200.00", method="mpesa", reference="QGH7XK2L9P")
    c = pay(billed, student=billed.ben, amount="300.00")
    c.void(by=billed.bursar, reason="test")
    client = client_for(billed.bursar)

    def ids(query):
        res = client.get(f"{API}?{query}")
        assert res.status_code == 200, res.json()
        return sorted(p["id"] for p in res.json())

    assert ids("") == sorted([a.pk, b.pk, c.pk])
    assert ids(f"student={billed.ben.pk}") == sorted([b.pk, c.pk])
    assert ids("method=mpesa") == [b.pk]
    assert ids("voided=true") == [c.pk]
    assert ids("voided=false") == sorted([a.pk, b.pk])
    assert ids(f"date_from={today - timedelta(days=1)}") == sorted([b.pk, c.pk])
    assert ids(f"date_to={today - timedelta(days=1)}") == [a.pk]
    assert ids(f"date_from={today - timedelta(days=10)}&date_to={today - timedelta(days=10)}") == [a.pk]


@pytest.mark.parametrize("query, field", [
    ("student=abc", "student"), ("student=1.5", "student"), ("method=bitcoin", "method"),
    ("voided=yes", "voided"), ("date_from=2027-13-01", "date_from"), ("date_to=31/01/2027", "date_to"),
    ("date_from=20270101", "date_from"), ("date_from=2027-02-01&date_to=2027-01-01", "date_to"),
])
def test_junk_filters_are_400(billed, query, field):
    res = client_for(billed.bursar).get(f"{API}?{query}")
    assert res.status_code == 400 and field in res.json()


def test_payment_list_costs_a_fixed_number_of_queries(billed, django_assert_max_num_queries):
    for i, s in enumerate([billed.amy, billed.ben, billed.cal] * 4):
        pay(billed, student=s, amount=f"{100 + i}.00")
    c = client_for(billed.bursar)
    # 1 payments query (students and users joined) + 3 account queries, whatever the number of rows.
    with django_assert_max_num_queries(4):
        res = c.get(API)
    assert len(res.json()) == 12


# ---------------------------------------------------------------- idempotency


def test_a_repeated_idempotency_key_returns_the_first_receipt(billed):
    key = {"Idempotency-Key": "pay-7c1f6e2a"}
    first = post(billed, headers=key, amount="2500.00")
    again = post(billed, headers=key, amount="2500.00")
    assert first.status_code == 201 and again.status_code == 200
    assert again.json()["receipt_number"] == first.json()["receipt_number"]
    assert Payment.objects.count() == 1


def test_an_idempotency_key_reused_for_different_details_is_refused(billed):
    post(billed, headers={"Idempotency-Key": "pay-1"}, amount="2500.00")
    res = post(billed, headers={"Idempotency-Key": "pay-1"}, amount="2600.00")
    assert res.status_code == 400 and "idempotency_key" in res.json()
    assert Payment.objects.count() == 1


def test_an_oversized_idempotency_key_is_refused(billed):
    assert post(billed, headers={"Idempotency-Key": "k" * 65}).status_code == 400
    assert not Payment.objects.exists()


# ---------------------------------------------------------------- concurrency (PostgreSQL)

pg_only = pytest.mark.skipif(connection.vendor != "postgresql",
                             reason="row locks need PostgreSQL (sqlite has no SELECT FOR UPDATE)")


def run_in_threads(n, target):
    results, errors = [], []
    start = threading.Barrier(n)

    def worker(i):
        try:
            start.wait()
            results.append(target(i))
        except Exception as exc:  # surfaced by the caller
            errors.append(exc)
        finally:
            connections.close_all()

    pool = [threading.Thread(target=worker, args=(i,)) for i in range(n)]
    for t in pool:
        t.start()
    for t in pool:
        t.join()
    return results, errors


@pg_only
@pytest.mark.django_db(transaction=True)
def test_parallel_payments_get_gapless_unique_receipt_numbers(school):
    per_thread, threads = 10, 4

    def record(i):
        return [pay(school, amount=f"{i + 1}.00").receipt_number for _ in range(per_thread)]

    results, errors = run_in_threads(threads, record)
    assert not errors
    year = timezone.localdate().year
    got = sorted(n for batch in results for n in batch)
    assert got == [DocumentSequence.format("RCT", year, n) for n in range(1, per_thread * threads + 1)]


@pg_only
@pytest.mark.django_db(transaction=True)
def test_two_voids_racing_void_once(school):
    p = pay(school)

    def void(i):
        Payment.objects.get(pk=p.pk).void(by=school.bursar, reason=f"racer {i}")
        return i

    results, errors = run_in_threads(4, void)
    assert len(results) == 1, (results, errors)
    assert len(errors) == 3 and all(isinstance(e, ValidationError) for e in errors)
    p.refresh_from_db()
    assert p.void_reason == f"racer {results[0]}"


@pg_only
@pytest.mark.django_db(transaction=True)
def test_the_same_mpesa_code_entered_twice_at_once_is_recorded_once(school):
    def record(i):
        return pay(school, student=[school.amy, school.ben][i % 2], method="mpesa", reference="QGH7XK2L9P")

    results, errors = run_in_threads(4, record)
    assert len(results) == 1, errors
    assert len(errors) == 3
    assert all(isinstance(e, ValidationError) and results[0].receipt_number in str(e) for e in errors)
    # The losers gave their numbers back: the next receipt follows straight on.
    assert pay(school).receipt_number.endswith("-00002")


@pg_only
@pytest.mark.django_db(transaction=True)
def test_a_double_submit_with_one_idempotency_key_creates_one_receipt(school):
    def record(i):
        return client_for(school.bursar).post(
            API, {"student": school.amy.pk, "amount": "750.00", "method": "cash"}, format="json",
            headers={"Idempotency-Key": "double-click-1"})

    results, errors = run_in_threads(4, record)
    assert not errors
    assert sorted(r.status_code for r in results) == [200, 200, 200, 201]
    assert len({r.json()["receipt_number"] for r in results}) == 1
    assert Payment.objects.count() == 1
