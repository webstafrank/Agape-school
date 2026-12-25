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
from .models import DocumentSequence, ImmutableRowError, Invoice, Payment, normalise_reference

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
@pytest.mark.parametrize("method, raw", [
    ("mpesa", "QGH7\u200bXK2L9P"),       # zero-width space
    ("mpesa", "QGH7\u00a0XK2L9P"),       # no-break space
    ("mpesa", "\ufeffQGH7XK2L9P"),       # byte-order mark
    ("mpesa", "QGH7\u2060XK2L\u200d9P"),  # word joiner, zero-width joiner
    ("mpesa", "ＱＧＨ７ＸＫ２Ｌ９Ｐ"),        # full-width letters and digits
    ("bank", "FT2027\u200bABC"),
    ("bank", "ft 2027\u00a0abc\u202f"),   # narrow no-break space
    ("bank", "\ufeffFT2027ABC\u200e"),    # left-to-right mark (category Cf)
])
def test_invisible_and_unicode_space_variants_are_the_same_reference(school, method, raw):
    clean = {"mpesa": "QGH7XK2L9P", "bank": "FT2027ABC"}[method]
    original = pay(school, method=method, reference=clean)
    assert normalise_reference(method, raw) == clean
    with pytest.raises(ValidationError) as e:
        pay(school, method=method, reference=raw)  # same student: a duplicate
    assert original.receipt_number in e.value.message_dict["reference"][0]


@pytest.mark.django_db
@pytest.mark.parametrize("method, first, again", [
    ("mpesa", "QGH7XK2L9P", "qgh7xk2l9p"),
    ("mpesa", "QGH7XK2L9P", " QGH7 XK2L9P "),
    ("bank", "FT24123ABC", "ft24123abc"),
    ("bank", "FT 24123 ABC", "FT24123ABC"),
])
def test_a_reference_is_never_on_two_open_receipts_for_one_student(school, method, first, again):
    original = pay(school, method=method, reference=first, transaction_total="5000.00")
    with pytest.raises(ValidationError) as e:
        pay(school, method=method, reference=again, transaction_total="5000.00")
    assert original.receipt_number in e.value.message_dict["reference"][0]
    assert "for this student" in e.value.message_dict["reference"][0]


@pytest.mark.django_db
def test_a_reference_without_a_split_total_cannot_go_on_a_second_child(school):
    # No transaction_total given: it defaults to the amount, so the code is fully used.
    original = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="3000.00")
    with pytest.raises(ValidationError) as e:
        pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P", amount="1000.00")
    assert original.receipt_number in str(e.value)


@pytest.mark.django_db
def test_cheque_numbers_and_other_methods_do_not_clash(school):
    # Until critic round 2 this test also recorded QGH7XK2L9P as M-Pesa and then as bank for
    # Amy and expected both. That is defect B (one transaction credited twice), contrary to the
    # owner rule; the cross-method cases now live in the "one namespace" tests below.
    pay(school, method="mpesa", reference="QGH7XK2L9P")
    pay(school, method="cheque", reference="QGH7XK2L9P")  # a cheque number never meets M-Pesa/bank
    pay(school, method="cheque", reference="000123")
    pay(school, method="cheque", reference="000123")  # cheques are never unique (owner decision 3)
    pay(school, method="cash", reference="QGH7XK2L9P")
    assert Payment.objects.count() == 5


# ------------------------------------------- M-Pesa and bank are one reference namespace (defect B)


@pytest.mark.django_db
@pytest.mark.parametrize("first, again, raw", [
    ("mpesa", "bank", "qgh7 xk2l9p"),
    ("bank", "mpesa", "QGH7XK2L9P"),
])
def test_the_same_code_as_mpesa_and_as_bank_for_one_student_is_refused(school, first, again, raw):
    """An M-Pesa paybill into the school's bank shows the M-Pesa code on the bank statement, so
    the same code typed once per method is one transaction: never two receipts for one child."""
    original = pay(school, method=first, reference="QGH7XK2L9P")
    with pytest.raises(ValidationError) as e:
        pay(school, method=again, reference=raw)
    message = e.value.message_dict["reference"][0]
    assert original.receipt_number in message and "for this student" in message
    assert original.get_method_display() in message
    assert Payment.objects.count() == 1


@pytest.mark.django_db
def test_a_split_may_mix_mpesa_and_bank_but_keeps_its_guards(school):
    a = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="10000.00")
    b = pay(school, student=school.ben, method="bank", reference="QGH7XK2L9P", amount="4000.00",
            transaction_total="10000.00")
    with pytest.raises(ValidationError) as e:  # nothing left of the 10,000
        pay(school, student=school.cal, method="bank", reference="qgh7xk2l9p", amount="0.01",
            transaction_total="10000.00")
    assert a.receipt_number in str(e.value) and b.receipt_number in str(e.value)
    assert "amount" in e.value.message_dict
    with pytest.raises(ValidationError) as e:  # another total for the same transaction
        pay(school, student=school.cal, method="mpesa", reference="QGH7XK2L9P", amount="1.00",
            transaction_total="12000.00")
    assert "transaction_total" in e.value.message_dict
    b.void(by=school.bursar, reason="Ben's share was entered against the wrong code")
    c = pay(school, student=school.cal, method="bank", reference="QGH7XK2L9P", amount="4000.00",
            transaction_total="10000.00")
    assert sum(p.amount for p in Payment.objects.open().filter(reference="QGH7XK2L9P")) == D("10000.00")
    assert c.receipt_number


@pytest.mark.django_db
def test_database_enforces_one_reference_per_student_across_mpesa_and_bank(school):
    first = pay(school, method="mpesa", reference="QGH7XK2L9P")
    clone = Payment(student=school.amy, amount=D("5"), method="bank", reference="QGH7XK2L9P",
                    transaction_total=D("5"), received_by=school.bursar, receipt_number="RCT-X-2",
                    paid_on=first.paid_on)
    with pytest.raises(IntegrityError), transaction.atomic():
        clone.save_base(raw=True)


@pytest.mark.django_db
@pytest.mark.parametrize("method, reference", [
    ("mpesa", "Q" * 61),
    ("bank", "A" * 61),
    ("bank", "A" * 100),
    ("bank", "FT26338XYZ/School fees John Doe Grade 4 Blue term 1 balance, activity fee and transport"),
    ("cheque", "0" * 80),
])
def test_an_over_long_reference_is_a_validation_error_not_a_database_error(school, method, reference):
    """Critic round 2 defect A: a 61+ character M-Pesa/bank reference reached the ReferenceLock
    INSERT (varchar 60) before any check and raised DataError. Now refused before the lock."""
    with pytest.raises(ValidationError) as e:
        pay(school, method=method, reference=reference, amount="10.00")
    assert "at most 60" in e.value.message_dict["reference"][0]
    assert not Payment.objects.exists()


@pytest.mark.parametrize("method", ["mpesa", "bank", "cheque", "cash"])
def test_normalising_a_reference_twice_changes_nothing(method):
    """Critic round 3 defect G: NFKC then upper() was not a fixed point for 8 Greek letters, and
    removing a zero-width space between a letter and an accent let a second NFKC compose them.
    The stored value, the lock key and the length check each normalise, so they must agree."""
    samples = [chr(cp) for cp in range(0x110000) if not 0xD800 <= cp <= 0xDFFF]
    samples += ["e​́", "ΐ" * 3, "q‍gh﻿7̈ x", "a ́b", "ΐ​ͅ"]
    for raw in samples:
        once = normalise_reference(method, raw)
        assert normalise_reference(method, once) == once, (method, [hex(ord(c)) for c in raw])


@pytest.mark.django_db
def test_a_reference_that_changes_when_upper_cased_is_stored_as_measured(school):
    """"ΐ" upper-cases to three code points that NFKC folds back to one. Before defect G was
    fixed, 21 of them were measured as 42 characters but reached the ReferenceLock INSERT as 63
    (DataError). Now the stored value, the lock key and the length check are one string."""
    from .models import ReferenceLock

    p = pay(school, method="bank", reference="ΐ" * 21, amount="10.00")
    assert len(p.reference) == 42
    assert ReferenceLock.objects.filter(reference=p.reference).exists()
    with pytest.raises(ValidationError) as e:  # 31 -> 62 stored characters
        pay(school, student=school.ben, method="bank", reference="ΐ" * 31, amount="10.00")
    assert "at most 60" in e.value.message_dict["reference"][0]
    assert Payment.objects.count() == 1


@pytest.mark.django_db
def test_a_reference_of_exactly_the_maximum_length_is_accepted(school):
    p = pay(school, method="bank", reference="A" * 60, amount="10.00")
    assert p.reference == "A" * 60
    # Blanks typed between groups do not count: 60 characters once normalised.
    q = pay(school, student=school.ben, method="bank", reference=" ".join(["B" * 10] * 6), amount="10.00")
    assert q.reference == "B" * 60


@pytest.mark.django_db
def test_a_voided_reference_can_be_entered_again(school):
    first = pay(school, method="mpesa", reference="QGH7XK2L9P")
    first.void(by=school.bursar, reason="Entered against the wrong student")
    again = pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P")
    assert again.receipt_number != first.receipt_number
    with pytest.raises(ValidationError):
        pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P")  # but only once while open


@pytest.mark.django_db
def test_database_enforces_one_reference_per_student_too(school):
    """Even past Payment.clean (raw ORM insert), the partial unique index refuses it."""
    first = pay(school, method="mpesa", reference="QGH7XK2L9P")
    clone = Payment(student=school.amy, amount=D("5"), method="mpesa", reference="QGH7XK2L9P",
                    transaction_total=D("5"), received_by=school.bursar, receipt_number="RCT-X-1",
                    paid_on=first.paid_on)
    with pytest.raises(IntegrityError), transaction.atomic():
        clone.save_base(raw=True)


# ---------------------------------------------------------------- sibling split (owner decision 5)


@pytest.mark.django_db
def test_one_mpesa_payment_split_between_siblings(school):
    """The parent paid 10,000 once for Amy and Ben: two receipts, one code, one total."""
    a = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="10000.00")
    b = pay(school, student=school.ben, method="mpesa", reference="qgh7xk2l9p", amount="4000.00",
            transaction_total="10000.00")
    assert (a.transaction_total, b.transaction_total) == (D("10000.00"), D("10000.00"))
    assert a.receipt_number != b.receipt_number and b.reference == "QGH7XK2L9P"


@pytest.mark.django_db
def test_a_split_can_never_exceed_the_transaction_total(school):
    a = pay(school, method="bank", reference="FT2027ABC", amount="6000.00", transaction_total="10000.00")
    with pytest.raises(ValidationError) as e:
        pay(school, student=school.ben, method="bank", reference="FT2027ABC", amount="4000.01",
            transaction_total="10000.00")
    msg = e.value.message_dict["amount"][0]
    assert a.receipt_number in msg and "at most 4,000.00 is left" in msg
    # Exactly the rest is fine; then nothing is left for a third child.
    pay(school, student=school.ben, method="bank", reference="FT2027ABC", amount="4000.00", transaction_total="10000.00")
    with pytest.raises(ValidationError, match="at most 0.00 is left"):
        pay(school, student=school.cal, method="bank", reference="FT2027ABC", amount="0.01",
            transaction_total="10000.00")


@pytest.mark.django_db
def test_every_part_must_carry_the_same_total(school):
    a = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="10000.00")
    with pytest.raises(ValidationError) as e:
        pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P", amount="1000.00",
            transaction_total="12000.00")
    msg = e.value.message_dict["transaction_total"][0]
    assert a.receipt_number in msg and "10,000.00" in msg


@pytest.mark.django_db
def test_a_part_larger_than_its_total_is_refused(school):
    with pytest.raises(ValidationError, match="more than the transaction total"):
        pay(school, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="5000.00")


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["cash", "cheque"])
def test_only_mpesa_and_bank_carry_a_transaction_total(school, method):
    with pytest.raises(ValidationError) as e:
        pay(school, method=method, reference="000123", transaction_total="5000.00")
    assert "transaction_total" in e.value.message_dict


@pytest.mark.django_db
def test_voiding_one_part_frees_its_share(school):
    a = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="10000.00")
    pay(school, student=school.ben, method="mpesa", reference="QGH7XK2L9P", amount="4000.00",
        transaction_total="10000.00")
    with pytest.raises(ValidationError):
        pay(school, student=school.cal, method="mpesa", reference="QGH7XK2L9P", amount="1.00",
            transaction_total="10000.00")
    a.void(by=school.bursar, reason="Amy's share was keyed wrong")
    fixed = pay(school, method="mpesa", reference="QGH7XK2L9P", amount="5000.00", transaction_total="10000.00")
    cal = pay(school, student=school.cal, method="mpesa", reference="QGH7XK2L9P", amount="1000.00",
              transaction_total="10000.00")
    assert fixed.pk and cal.pk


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


@pytest.mark.parametrize("method, reference", [("mpesa", "Q" * 61), ("bank", "A" * 61), ("bank", "A" * 100)])
def test_an_over_long_reference_via_api_is_a_400_with_a_clear_message(billed, method, reference):
    res = post(billed, method=method, reference=reference, amount="10.00")
    assert res.status_code == 400, res.content
    assert "at most 60" in res.json()["reference"][0]
    assert not Payment.objects.exists()


def test_an_over_long_reference_via_api_counts_only_stored_characters(billed):
    """The 60 limit is on the stored form, so blanks between groups do not push it over."""
    res = post(billed, method="bank", reference=" ".join(["C" * 10] * 6), amount="10.00")
    assert res.status_code == 201, res.json()
    assert res.json()["reference"] == "C" * 60
    res = post(billed, method="bank", reference="D" * 241, amount="10.00")
    assert res.status_code == 400 and "reference" in res.json()


def test_cannot_record_a_payment_for_a_non_student(billed):
    res = post(billed, student=billed.teacher.pk)
    assert res.status_code == 400 and "student" in res.json()


def test_duplicate_reference_via_api_names_the_earlier_receipt(billed):
    first = post(billed, method="bank", reference="FT24123ABC").json()
    res = post(billed, method="bank", reference=" ft24123abc​ ")
    assert res.status_code == 400
    assert first["receipt_number"] in res.json()["reference"][0]


def test_the_same_code_via_api_as_mpesa_then_bank_is_a_400_naming_the_receipt(billed):
    first = post(billed, method="mpesa", reference="QGH7XK2L9P").json()
    res = post(billed, method="bank", reference="qgh7xk2l9p")
    assert res.status_code == 400
    assert first["receipt_number"] in res.json()["reference"][0]
    assert Payment.objects.count() == 1


def test_sibling_split_via_api(billed):
    first = post(billed, method="mpesa", reference="QGH7XK2L9P", amount="6000.00", transaction_total="10000.00")
    assert first.status_code == 201 and first.json()["transaction_total"] == "10000.00"
    over = post(billed, student=billed.ben.pk, method="mpesa", reference="QGH7XK2L9P", amount="5000.00",
                transaction_total="10000.00")
    assert over.status_code == 400 and first.json()["receipt_number"] in over.json()["amount"][0]
    ok = post(billed, student=billed.ben.pk, method="mpesa", reference="QGH7XK2L9P", amount="4000.00",
              transaction_total="10000.00")
    assert ok.status_code == 201
    # Without a total, an M-Pesa payment's total is its own amount.
    assert post(billed, method="mpesa", reference="QGH7XK2L9Z", amount="700.00").json()["transaction_total"] == "700.00"
    assert post(billed, method="cash").json()["transaction_total"] is None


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


FIRST = {"amount": "2500.00", "method": "mpesa", "reference": "QGH7XK2L9P", "paid_on": "2026-11-30",
         "note": "Paid by mother", "transaction_total": "5000.00"}


@pytest.mark.parametrize("change", [
    {"student": "ben"}, {"amount": "2600.00"}, {"method": "bank"}, {"reference": "QGH7XK2L9Z"},
    {"paid_on": "2026-11-29"}, {"paid_on": None}, {"note": "Paid by father"}, {"note": ""},
    {"transaction_total": "6000.00"}, {"transaction_total": None},
])
def test_an_idempotency_key_replayed_with_any_field_changed_is_refused(billed, change):
    key = {"Idempotency-Key": "pay-1"}
    assert post(billed, headers=key, **FIRST).status_code == 201
    body = {**FIRST, **change}
    if body.get("student") == "ben":
        body["student"] = billed.ben.pk
    body = {k: v for k, v in body.items() if v is not None}
    res = post(billed, headers=key, **body)
    assert res.status_code == 400, res.json()
    field = next(iter(change)).removesuffix("_id")
    assert field in res.json()["idempotency_key"][0]
    assert Payment.objects.count() == 1


def test_an_idempotency_key_replayed_with_the_same_fields_in_another_spelling_is_the_same(billed):
    key = {"Idempotency-Key": "pay-2"}
    first = post(billed, headers=key, **FIRST).json()
    again = post(billed, headers=key, **{**FIRST, "reference": " qgh7 xk2l9p ", "note": " Paid by mother ",
                                          "amount": "2500", "transaction_total": "5000.0"})
    assert again.status_code == 200 and again.json()["receipt_number"] == first["receipt_number"]


def test_replaying_the_key_of_a_voided_receipt_is_409(billed):
    key = {"Idempotency-Key": "pay-3"}
    first = post(billed, headers=key, **FIRST).json()
    client_for(billed.bursar).post(f"{API}{first['id']}/void/", {"reason": "Bounced"}, format="json")
    res = post(billed, headers=key, **FIRST)
    assert res.status_code == 409
    assert "voided" in res.json()["idempotency_key"][0] and res.json()["receipt_number"] == first["receipt_number"]
    assert Payment.objects.count() == 1
    # A new key records it again (the voided reference is free).
    assert post(billed, headers={"Idempotency-Key": "pay-4"}, **FIRST).status_code == 201


def _win_the_race_with(monkeypatch, send):
    """Run `send` (a whole request) just before the next Payment.save, i.e. after that
    request's own key lookup found nothing. Sequential, so it hits the race every time."""
    real, winners = Payment.save, []

    def save(self, *args, **kwargs):
        if not winners and not self.pk:
            winners.append(None)  # the winner's own save must not recurse
            winners[0] = send()
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Payment, "save", save)
    return winners


@pytest.mark.django_db
@pytest.mark.parametrize("how", [
    {"method": "cash"},
    {"method": "mpesa", "reference": "QGH7XK2L9P"},
    {"method": "bank", "reference": "FT26001ABC"},
    {"method": "cheque", "reference": "000123"},
])
def test_a_request_that_loses_the_race_for_its_key_replays_the_receipt(school, monkeypatch, how):
    # It used to be a 400: the raw constraint name, or for M-Pesa "Void that receipt first",
    # which invited the bursar to void the genuine receipt.
    key = {"Idempotency-Key": "race-1"}
    winners = _win_the_race_with(monkeypatch, lambda: post(school, headers=key, **how))
    loser = post(school, headers=key, **how)
    assert winners[0].status_code == 201
    assert loser.status_code == 200, loser.json()
    assert loser.json()["receipt_number"] == winners[0].json()["receipt_number"]
    assert Payment.objects.count() == 1


@pytest.mark.django_db
def test_losing_the_race_with_a_different_amount_is_still_refused(school, monkeypatch):
    key = {"Idempotency-Key": "race-2"}
    _win_the_race_with(monkeypatch, lambda: post(school, headers=key, amount="500.00"))
    loser = post(school, headers=key, amount="900.00")
    assert loser.status_code == 400 and "amount" in loser.json()["idempotency_key"][0]
    assert Payment.objects.count() == 1


@pytest.mark.django_db
def test_losing_the_race_to_a_receipt_already_voided_is_a_409(school, monkeypatch):
    key = {"Idempotency-Key": "race-5"}

    def record_and_void():
        res = post(school, headers=key)
        Payment.objects.get(idempotency_key="race-5").void(by=school.bursar, reason="wrong pupil")
        return res

    _win_the_race_with(monkeypatch, record_and_void)
    assert post(school, headers=key).status_code == 409
    assert Payment.objects.count() == 1


@pytest.mark.django_db
def test_a_reference_clash_under_another_key_is_still_refused(school, monkeypatch):
    how = {"method": "mpesa", "reference": "QGH7XK2L9P"}
    _win_the_race_with(monkeypatch, lambda: post(school, headers={"Idempotency-Key": "race-3"}, **how))
    loser = post(school, headers={"Idempotency-Key": "race-4"}, **how)
    assert loser.status_code == 400 and "reference" in loser.json()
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
def test_parallel_splits_of_one_payment_cannot_overshoot_its_total(school):
    """Six bursar sessions each try to put 3,000 of one 10,000 M-Pesa payment on a different
    child at the same moment. Without the ReferenceLock every check would pass (each sees no
    other part); with it, exactly three parts fit and the sum never exceeds the total."""
    from django.contrib.auth import get_user_model

    kids = [school.amy, school.ben, school.cal] + [
        get_user_model().objects.create_user(username=f"S-KID{i}", password="pw-not-real-123", role="student")
        for i in range(3)]

    def record(i):
        return pay(school, student=kids[i], method="mpesa", reference="QGH7XK2L9P", amount="3000.00",
                   transaction_total="10000.00")

    for _ in range(3):  # repeat: a race that passes once by luck must not pass three times
        results, errors = run_in_threads(len(kids), record)
        assert len(results) == 3, errors
        assert len(errors) == 3 and all(isinstance(e, ValidationError) and "is left" in str(e) for e in errors)
        open_parts = Payment.objects.open().filter(reference="QGH7XK2L9P")
        assert sum(p.amount for p in open_parts) == D("9000.00")
        for p in open_parts:
            p.void(by=school.bursar, reason="reset for the next round")


@pg_only
@pytest.mark.django_db(transaction=True)
def test_parallel_splits_entered_as_mpesa_and_as_bank_share_one_lock(school):
    """The same race with half the parts typed as bank: one lock per reference, not per method,
    so the bank parts cannot slip past the M-Pesa parts (critic round 2 defect B)."""
    from django.contrib.auth import get_user_model

    kids = [school.amy, school.ben, school.cal] + [
        get_user_model().objects.create_user(username=f"S-MIX{i}", password="pw-not-real-123", role="student")
        for i in range(3)]

    def record(i):
        return pay(school, student=kids[i], method=("mpesa", "bank")[i % 2], reference="QGH7XK2L9P",
                   amount="3000.00", transaction_total="10000.00")

    for _ in range(3):
        results, errors = run_in_threads(len(kids), record)
        assert len(results) == 3, errors
        assert len(errors) == 3 and all(isinstance(e, ValidationError) and "is left" in str(e) for e in errors)
        open_parts = Payment.objects.open().filter(reference="QGH7XK2L9P")
        assert sum(p.amount for p in open_parts) == D("9000.00")
        for p in open_parts:
            p.void(by=school.bursar, reason="reset for the next round")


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
