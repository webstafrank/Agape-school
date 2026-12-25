"""Expenses, expense categories and PV voucher numbers: model rules, the API, voiding,
idempotency, Decimal money, the seed migration and concurrency (PostgreSQL).

Rules live on the models (finance/models.py Expense, ExpenseCategory), so most are tested
there first and then once through the API to prove the 400 carries the message. Permissions
are swept with every other finance route in finance/test_permissions.py.
"""
import importlib
from datetime import date, timedelta
from decimal import Decimal as D

import pytest
from django.apps import apps as global_apps
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, models
from django.db.models import ProtectedError
from django.utils import timezone

from .conftest import client_for
from .models import (
    REFERENCE_MAX_LENGTH,
    DocumentSequence,
    Expense,
    ExpenseCategory,
    ImmutableRowError,
    Invoice,
    Payment,
    normalise_multiline_text,
)
from .test_payments import pg_only, run_in_threads

API = "/api/finance/expenses/"
CATS = "/api/finance/expense-categories/"
CLOUD = "https://res.cloudinary.com/njy6wgkg/image/upload/v1/receipts/pv-1.jpg"
MAX_MONEY = "9999999999.99"
seed_migration = importlib.import_module("finance.migrations.0006_seed_expense_categories")


@pytest.fixture
def books(school):
    """The school plus categories of its own (test names, so the seeded ones never matter)."""
    s = school
    s.kitchen = ExpenseCategory.objects.create(name="Kitchen")
    s.repairs = ExpenseCategory.objects.create(name="Repairs")
    s.retired = ExpenseCategory.objects.create(name="Old generator fuel", is_active=False)
    return s


def spend(s, amount="1000.00", category=None, method="cash", reference="", payee="Mama Mboga",
          description="Vegetables for lunch", **kw):
    return Expense.objects.create(category=category or s.kitchen, amount=D(amount), method=method,
                                  reference=reference, payee=payee, description=description,
                                  recorded_by=s.bursar, **kw)


def post(s, user=None, headers=None, **data):
    body = {"category": s.kitchen.pk, "amount": "1000.00", "method": "cash", "payee": "Mama Mboga",
            "description": "Vegetables for lunch", **data}
    return client_for(user or s.bursar).post(API, body, format="json", headers=headers or {})


def last_year_dec_31():
    today = timezone.localdate()
    return date(today.year - 1, 12, 31)


# ---------------------------------------------------------------- voucher numbers


@pytest.mark.django_db
def test_voucher_numbers_are_gapless_per_year_of_paid_on(books):
    year = timezone.localdate().year
    a = spend(books)
    b = spend(books, paid_on=last_year_dec_31())
    c = spend(books)
    d = spend(books, paid_on=date(year, 1, 1))
    assert a.voucher_number == f"PV-{year}-00001"
    assert b.voucher_number == f"PV-{year - 1}-00001"  # the year boundary opens its own series
    assert c.voucher_number == f"PV-{year}-00002"
    assert d.voucher_number == f"PV-{year}-00003"


@pytest.mark.django_db
def test_vouchers_and_receipts_are_separate_series(books):
    year = timezone.localdate().year
    Payment.objects.create(student=books.amy, amount=D("5"), method="cash", received_by=books.bursar)
    assert spend(books).voucher_number == f"PV-{year}-00001"
    assert DocumentSequence.objects.get(prefix="RCT", year=year).last_value == 1


@pytest.mark.django_db
def test_a_refused_expense_does_not_burn_a_voucher_number(books):
    for bad in ({"amount": "0.00"}, {"method": "mpesa"}, {"category": books.retired},
                {"paid_on": timezone.localdate() + timedelta(days=1)}, {"receipt_url": "http://x.test/r.jpg"}):
        with pytest.raises(ValidationError):
            spend(books, **bad)
    assert spend(books).voucher_number.endswith("-00001")


@pytest.mark.django_db
def test_a_failed_insert_after_numbering_rolls_the_number_back(books, monkeypatch):
    original = Expense.save_base

    def boom(self, *a, **k):
        raise IntegrityError("simulated")

    monkeypatch.setattr(Expense, "save_base", boom)
    with pytest.raises(IntegrityError):
        spend(books)
    monkeypatch.setattr(Expense, "save_base", original)
    assert spend(books).voucher_number.endswith("-00001")
    assert DocumentSequence.objects.get(prefix="PV").last_value == 1


@pytest.mark.django_db
def test_a_hand_picked_voucher_number_is_refused(books):
    with pytest.raises(ValidationError, match="assigned automatically"):
        spend(books, voucher_number="PV-2026-99999")
    assert not Expense.objects.exists()


@pytest.mark.django_db
def test_a_voided_expense_keeps_its_voucher_number_and_the_series_carries_on(books):
    a = spend(books)
    a.void(by=books.bursar, reason="Entered twice")
    assert a.voucher_number.endswith("-00001") and a.is_void
    assert spend(books).voucher_number.endswith("-00002")


# ---------------------------------------------------------------- fields and rules


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["mpesa", "bank", "cheque"])
def test_reference_is_required_except_for_cash(books, method):
    with pytest.raises(ValidationError, match="required for"):
        spend(books, method=method, reference="   ")
    assert spend(books, method="cash").reference == ""


@pytest.mark.django_db
@pytest.mark.parametrize("method, raw, stored", [
    ("mpesa", " qgh7 xk2l9p ", "QGH7XK2L9P"),
    ("mpesa", "QGH7​XK2L9P", "QGH7XK2L9P"),
    ("bank", "ft 2611  abc", "FT2611ABC"),
    ("cheque", "  000 123\t45 ", "000 123 45"),
    ("cash", " petty  cash book p.4 ", "petty cash book p.4"),
])
def test_references_are_stored_with_the_shared_normalisation(books, method, raw, stored):
    assert spend(books, method=method, reference=raw).reference == stored


@pytest.mark.django_db
@pytest.mark.parametrize("bad", ["QGH7XK2L9", "QGH7XK2L9PX", "QGH7-XK2L9", "ＱＧＨ７ＸＫ２Ｌ９Ｐé"])
def test_malformed_mpesa_codes_are_refused(books, bad):
    with pytest.raises(ValidationError, match="10 letters and digits"):
        spend(books, method="mpesa", reference=bad)


@pytest.mark.django_db
@pytest.mark.parametrize("method, reference", [("mpesa", "QGH7XK2L9P"), ("bank", "FT26110042"), ("cheque", "000123")])
def test_one_transfer_can_pay_several_bills(books, method, reference):
    # References are NOT unique on expenses: one bank transfer can settle several supplier bills.
    a = spend(books, method=method, reference=reference, amount="100.00")
    b = spend(books, method=method, reference=reference, amount="250.00", category=books.repairs)
    assert a.reference == b.reference and a.voucher_number != b.voucher_number


@pytest.mark.django_db
@pytest.mark.parametrize("method", ["bank", "cheque", "cash"])
def test_an_over_long_reference_is_a_validation_error_not_a_database_error(books, method):
    with pytest.raises(ValidationError, match=f"at most {REFERENCE_MAX_LENGTH} fit"):
        spend(books, method=method, reference="X" * (REFERENCE_MAX_LENGTH + 1))
    assert spend(books, method=method, reference="X" * REFERENCE_MAX_LENGTH).reference == "X" * REFERENCE_MAX_LENGTH


@pytest.mark.django_db
def test_payee_and_description_are_required_and_trimmed(books):
    e = spend(books, payee="  Juma   Hardware  ", description="  Two padlocks  ")
    assert e.payee == "Juma Hardware" and e.description == "Two padlocks"
    with pytest.raises(ValidationError) as err:
        spend(books, payee=" \t ", description="  ")
    assert err.value.message_dict == {
        "payee": ["Enter who was paid (a person or a business)."],
        "description": ['Say what the money was for, e.g. "Repaired the Grade 4 classroom door".'],
    }


@pytest.mark.django_db
def test_paid_on_defaults_to_today_and_must_be_plausible(books):
    assert spend(books).paid_on == timezone.localdate()
    with pytest.raises(ValidationError, match="in the future"):
        spend(books, paid_on=timezone.localdate() + timedelta(days=1))
    with pytest.raises(ValidationError, match="too far back"):
        spend(books, paid_on=date(1999, 12, 31))
    assert spend(books, paid_on=date(2000, 1, 1)).voucher_number == "PV-2000-00001"


@pytest.mark.django_db
@pytest.mark.parametrize("amount", ["0.00", "-5.00", "0.001", "10000000000.00", "12345678901.00"])
def test_bad_amounts_are_refused(books, amount):
    with pytest.raises(ValidationError):
        spend(books, amount=amount)
    assert not Expense.objects.exists()


@pytest.mark.django_db
def test_the_largest_amount_is_stored_exactly(books):
    e = spend(books, amount=MAX_MONEY)
    e.refresh_from_db()
    assert e.amount == D(MAX_MONEY) and isinstance(e.amount, D)


@pytest.mark.django_db
def test_an_inactive_category_cannot_be_chosen_but_old_expenses_keep_theirs(books):
    with pytest.raises(ValidationError, match="Choose an active category"):
        spend(books, category=books.retired)
    e = spend(books, category=books.repairs)
    books.repairs.is_active = False
    books.repairs.save()
    e.refresh_from_db()
    assert e.category == books.repairs
    e.void(by=books.bursar, reason="Wrong amount")  # voiding never re-checks the category
    assert e.is_void


@pytest.mark.django_db
@pytest.mark.parametrize("url, message", [
    ("http://res.cloudinary.com/agape/r.jpg", "https://"),
    ("https://evil.example.com/r.jpg", "must be hosted on one of"),
    ("javascript:alert(1)", "https://"),
    ("https://res.cloudinary.com.evil.example/r.jpg", "must be hosted on one of"),
    ("https://lh3.googleusercontent.com/a/someone-elses.jpg", "must start with"),
    ("https://res.cloudinary.com/" + "a" * 600 + ".jpg", "at most 500 characters"),
    ("not a url", "https://"),
])
def test_receipt_urls_must_be_https_on_an_allowed_host(books, url, message):
    with pytest.raises(ValidationError) as err:
        spend(books, receipt_url=url)
    assert message in " ".join(err.value.message_dict["receipt_url"])


@pytest.mark.django_db
def test_receipt_url_is_optional_and_trimmed(books):
    assert spend(books).receipt_url == "" and not spend(books).has_receipt
    e = spend(books, receipt_url=f"  {CLOUD}  ")
    assert e.receipt_url == CLOUD and e.has_receipt
    assert spend(books, receipt_url="https://lh3.googleusercontent.com/pw/AP1GczN/receipt").has_receipt


@pytest.mark.django_db
@pytest.mark.parametrize("field, value", [
    ("amount", D("0.00")), ("amount", D("-1.00")), ("reference", ""), ("payee", ""), ("description", ""),
])
def test_the_database_refuses_what_the_model_refuses(books, field, value):
    # models.QuerySet is Django's base queryset: it skips every rule in Expense.save, as raw SQL
    # would. The check constraints still hold.
    row = Expense(category=books.kitchen, amount=D("10.00"), method="bank", reference="FT1", payee="P",
                  description="D", recorded_by=books.bursar, voucher_number="PV-2000-00001")
    setattr(row, field, value)
    with pytest.raises(IntegrityError):
        models.QuerySet(Expense).bulk_create([row])


# ---------------------------------------------------------------- immutability and void


@pytest.mark.django_db
def test_expenses_are_immutable_after_posting(books):
    e = spend(books, amount="2500.00")
    for field, value in (("amount", D("25000.00")), ("payee", "Someone else"), ("category", books.repairs),
                         ("receipt_url", CLOUD), ("voucher_number", "PV-2026-00009")):
        fresh = Expense.objects.get(pk=e.pk)
        setattr(fresh, field, value)
        with pytest.raises(ImmutableRowError):
            fresh.save()
    with pytest.raises(ImmutableRowError):
        e.delete()
    with pytest.raises(ImmutableRowError):
        Expense.objects.filter(pk=e.pk).update(amount=D("1"))
    with pytest.raises(ImmutableRowError):
        Expense.objects.filter(pk=e.pk).delete()
    with pytest.raises(ImmutableRowError):
        Expense.objects.bulk_create([Expense(category=books.kitchen, amount=D("1"), method="cash", payee="P",
                                             description="D", recorded_by=books.bursar)])
    e.refresh_from_db()
    assert e.amount == D("2500.00") and e.payee == "Mama Mboga"


@pytest.mark.django_db
def test_void_needs_a_reason_and_happens_once(books):
    e = spend(books)
    with pytest.raises(ValidationError, match="why"):
        e.void(by=books.bursar, reason="   ")
    e.void(by=books.bursar, reason=" Duplicate entry ")
    assert e.is_void and e.void_reason == "Duplicate entry" and e.voided_by == books.bursar
    with pytest.raises(ValidationError, match="already void"):
        e.void(by=books.bursar, reason="again")
    # Voiding is the only change: the void fields cannot be rewritten through save() either.
    e.void_reason = "something else"
    with pytest.raises(ImmutableRowError):
        e.save()


@pytest.mark.django_db
def test_void_takes_a_row_lock(books):
    e = spend(books)
    from django.test.utils import CaptureQueriesContext

    with CaptureQueriesContext(connection) as ctx:
        e.void(by=books.bursar, reason="Lock check")
    if connection.vendor == "postgresql":
        assert any("FOR UPDATE" in q["sql"] for q in ctx.captured_queries)


# ---------------------------------------------------------------- categories (model)


@pytest.mark.django_db
def test_category_names_are_trimmed_and_unique_ignoring_case(books):
    assert ExpenseCategory.objects.create(name="  School   trips ").name == "School trips"
    for clash in ("kitchen", "KITCHEN ", " Kitchen", "old generator FUEL"):
        with pytest.raises(ValidationError, match="There is already a category called"):
            ExpenseCategory.objects.create(name=clash)
    with pytest.raises(ValidationError, match="reactivate it instead"):
        ExpenseCategory.objects.create(name="old generator fuel")
    with pytest.raises(ValidationError, match="Give the category a name"):
        ExpenseCategory.objects.create(name="   ")


@pytest.mark.django_db
def test_renaming_follows_the_same_rules(books):
    books.repairs.name = "kitchen"
    with pytest.raises(ValidationError, match='"Kitchen"'):
        books.repairs.save()
    books.kitchen.name = "KITCHEN"  # a category may change the case of its own name
    books.kitchen.save()
    assert ExpenseCategory.objects.get(pk=books.kitchen.pk).name == "KITCHEN"


@pytest.mark.django_db
def test_a_used_category_is_never_deleted_even_when_its_expenses_are_void(books):
    e = spend(books, category=books.repairs)
    e.void(by=books.bursar, reason="Wrong category")
    with pytest.raises(ValidationError, match="used by 1 expense"):
        books.repairs.delete()
    with pytest.raises(ProtectedError):  # any other path (queryset delete, raw ORM) meets PROTECT
        ExpenseCategory.objects.filter(pk=books.repairs.pk).delete()
    assert ExpenseCategory.objects.filter(pk=books.repairs.pk).exists()
    unused = ExpenseCategory.objects.create(name="Never used")
    unused.delete()
    assert not ExpenseCategory.objects.filter(name="Never used").exists()


@pytest.mark.django_db
def test_the_database_refuses_a_case_variant_name(books):
    with pytest.raises(IntegrityError):
        models.QuerySet(ExpenseCategory).bulk_create([ExpenseCategory(name="kitchen")])


# ---------------------------------------------------------------- seed migration


@pytest.mark.django_db
def test_seed_migration_adds_the_six_categories_and_reverses_cleanly(books):
    ExpenseCategory.objects.filter(name__in=seed_migration.SEED).delete()  # whatever the test DB holds
    seed_migration.seed(global_apps, None)
    seeded = set(ExpenseCategory.objects.filter(name__in=seed_migration.SEED).values_list("name", flat=True))
    assert seeded == {"Salaries", "Food", "Maintenance", "Utilities", "Transport", "Supplies"}
    seed_migration.seed(global_apps, None)  # re-running adds nothing
    assert ExpenseCategory.objects.filter(name__in=seed_migration.SEED).count() == 6
    # A used seeded category survives the reverse; the unused ones go; the bursar's own stay.
    spend(books, category=ExpenseCategory.objects.get(name="Food"))
    seed_migration.unseed(global_apps, None)
    assert list(ExpenseCategory.objects.filter(name__in=seed_migration.SEED).values_list("name", flat=True)) == ["Food"]
    assert ExpenseCategory.objects.filter(pk=books.kitchen.pk).exists()


@pytest.mark.django_db
def test_seed_migration_respects_an_existing_name_in_another_case(books):
    ExpenseCategory.objects.filter(name__in=seed_migration.SEED).delete()
    ExpenseCategory.objects.create(name="FOOD")
    seed_migration.seed(global_apps, None)
    assert ExpenseCategory.objects.filter(name__iexact="food").count() == 1


@pytest.mark.django_db(transaction=True)
def test_the_seed_migration_unapplies_and_reapplies_through_migrate():
    """The real migrate command, both directions: categories only, never an expense."""
    from django.core.management import call_command

    call_command("migrate", "finance", "0005", verbosity=0)
    assert not ExpenseCategory.objects.filter(name__in=seed_migration.SEED).exists()
    call_command("migrate", "finance", verbosity=0)
    assert set(ExpenseCategory.objects.values_list("name", flat=True)) >= set(seed_migration.SEED)
    assert not Expense.objects.exists()


# ---------------------------------------------------------------- expenses API


def test_bursar_records_an_expense(books):
    res = post(books, amount="4500.5", method="mpesa", reference="qgh7 xk2l9p", payee=" Juma  Hardware ",
               description=" Padlocks ", receipt_url=CLOUD, paid_on=str(last_year_dec_31()))
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["voucher_number"] == f"PV-{last_year_dec_31().year}-00001"
    assert body["category"] == {"id": books.kitchen.pk, "name": "Kitchen", "is_active": True}
    assert body["amount"] == "4500.50" and body["reference"] == "QGH7XK2L9P"
    assert body["payee"] == "Juma Hardware" and body["description"] == "Padlocks"
    assert body["receipt_url"] == CLOUD and body["has_receipt"] is True
    assert body["recorded_by_name"] == "Bea Bursar" and body["method_label"] == "M-Pesa"
    assert body["voided"] is False and body["void_reason"] == "" and body["voided_by_name"] is None
    assert client_for(books.admin).get(f"{API}{body['id']}/").json() == body


@pytest.mark.parametrize("data, field, message", [
    ({"category": None}, "category", "null"),
    ({"category": 999999}, "category", "No category with that id"),
    ({"category": "1.5"}, "category", "whole number"),
    ({"category": "retired"}, "category", "Choose an active category"),
    ({"amount": "0"}, "amount", ""),
    ({"amount": "-1"}, "amount", ""),
    ({"amount": "NaN"}, "amount", ""),
    ({"amount": "Infinity"}, "amount", ""),
    ({"amount": "1.001"}, "amount", ""),
    ({"amount": "10000000000.00"}, "amount", ""),
    ({"method": "bitcoin"}, "method", 'Unknown method "bitcoin"'),
    ({"method": "opening_balance"}, "method", "Unknown method"),
    ({"method": "cheque"}, "reference", "Enter the cheque number"),
    ({"method": "mpesa", "reference": "ABC"}, "reference", "10 letters and digits"),
    ({"reference": "x" * (REFERENCE_MAX_LENGTH + 1)}, "reference", f"at most {REFERENCE_MAX_LENGTH} fit"),
    ({"paid_on": "2999-01-01"}, "paid_on", "in the future"),
    ({"paid_on": "1027-01-01"}, "paid_on", "too far back"),
    ({"paid_on": "31/01/2027"}, "paid_on", ""),
    ({"payee": "  "}, "payee", "Enter who was paid"),
    ({"payee": "p" * 201}, "payee", ""),
    ({"description": ""}, "description", "Say what the money was for"),
    ({"receipt_url": "http://res.cloudinary.com/a.jpg"}, "receipt_url", "https://"),
    ({"receipt_url": "https://evil.example.com/a.jpg"}, "receipt_url", "must be hosted"),
    ({"receipt_url": "javascript:alert(1)"}, "receipt_url", "https://"),
    ({"receipt_url": "https://res.cloudinary.com/" + "a" * 600}, "receipt_url", ""),
])
def test_bad_expense_input_is_a_400_naming_the_field(books, data, field, message):
    if data.get("category") == "retired":
        data = {**data, "category": books.retired.pk}
    res = post(books, **data)
    assert res.status_code == 400, res.json()
    assert field in res.json(), res.json()
    assert message in " ".join(res.json()[field])
    assert not Expense.objects.exists() and not DocumentSequence.objects.filter(prefix="PV").exists()


def test_a_missing_payee_or_description_is_a_400(books):
    res = client_for(books.bursar).post(API, {"category": books.kitchen.pk, "amount": "5", "method": "cash"},
                                        format="json")
    assert res.status_code == 400 and {"payee", "description"} <= set(res.json())


def test_expenses_cannot_be_edited_or_deleted_via_api(books):
    e = post(books).json()
    c = client_for(books.bursar)
    assert c.patch(f"{API}{e['id']}/", {"amount": "1.00"}, format="json").status_code == 405
    assert c.put(f"{API}{e['id']}/", {"amount": "1.00"}, format="json").status_code == 405
    assert c.delete(f"{API}{e['id']}/").status_code == 405
    assert Expense.objects.get().amount == D("1000.00")


def test_void_via_api(books):
    e = post(books, amount="5000.00").json()
    c = client_for(books.bursar)
    assert c.post(f"{API}{e['id']}/void/", {"reason": "  "}, format="json").status_code == 400
    res = c.post(f"{API}{e['id']}/void/", {"reason": "Supplier refunded"}, format="json")
    assert res.status_code == 200
    body = res.json()
    assert body["voided"] and body["void_reason"] == "Supplier refunded" and body["voided_by_name"] == "Bea Bursar"
    assert body["voucher_number"] == e["voucher_number"] and body["voided_at"]
    again = c.post(f"{API}{e['id']}/void/", {"reason": "Again"}, format="json")
    assert again.status_code == 400 and "already void" in again.json()["expense"][0]
    assert c.post(f"{API}999999/void/", {"reason": "x"}, format="json").status_code == 404


# ---------------------------------------------------------------- Decimal money


def test_amounts_add_up_exactly(books):
    post(books, amount="0.10")
    post(books, amount="0.20")
    res = client_for(books.bursar).get(f"{API}summary/").json()
    assert res["open_total"] == "0.30"  # 0.1 + 0.2 as floats is 0.30000000000000004
    assert [e["amount"] for e in client_for(books.bursar).get(API).json()] == ["0.20", "0.10"]


def test_a_json_number_is_read_as_its_decimal_text_not_a_float(books):
    res = post(books, amount=0.1)
    assert res.status_code == 201 and res.json()["amount"] == "0.10"
    assert Expense.objects.get().amount == D("0.10")


def test_the_largest_amount_round_trips_and_one_cent_more_is_a_400(books):
    res = post(books, amount=MAX_MONEY)
    assert res.status_code == 201 and res.json()["amount"] == MAX_MONEY
    post(books, amount=MAX_MONEY)
    # Totals are wider than one row's column, so two maximal rows still sum exactly.
    assert client_for(books.bursar).get(f"{API}summary/").json()["open_total"] == "19999999999.98"
    over = post(books, amount="10000000000.00")
    assert over.status_code == 400 and "amount" in over.json()


# ---------------------------------------------------------------- list, filters, summary


@pytest.fixture
def ledger(books):
    today = timezone.localdate()
    b = books
    b.e_old = spend(b, amount="100.00", paid_on=today - timedelta(days=10), payee="Juma Hardware",
                    category=b.repairs, receipt_url=CLOUD)
    b.e_mpesa = spend(b, amount="200.00", method="mpesa", reference="QGH7XK2L9P", payee="Kibe Grocers")
    b.e_void = spend(b, amount="300.00", payee="Juma hardware ltd")
    b.e_void.void(by=b.bursar, reason="test")
    b.e_bank = spend(b, amount="400.00", method="bank", reference="FT1", payee="Kenya Power", receipt_url=CLOUD)
    return b


def ids(s, query, user=None):
    res = client_for(user or s.bursar).get(f"{API}?{query}")
    assert res.status_code == 200, res.json()
    return [e["id"] for e in res.json()]


def test_list_is_newest_first(ledger):
    s = ledger
    assert ids(s, "") == [s.e_bank.pk, s.e_void.pk, s.e_mpesa.pk, s.e_old.pk]


def test_list_filters(ledger):
    s, today = ledger, timezone.localdate()

    def got(query):
        return sorted(ids(s, query))

    assert got(f"category={s.repairs.pk}") == [s.e_old.pk]
    assert got("method=mpesa") == [s.e_mpesa.pk]
    assert got("voided=true") == [s.e_void.pk]
    assert got("voided=false") == sorted([s.e_old.pk, s.e_mpesa.pk, s.e_bank.pk])
    assert got("has_receipt=true") == sorted([s.e_old.pk, s.e_bank.pk])
    assert got("has_receipt=false") == sorted([s.e_mpesa.pk, s.e_void.pk])
    assert got("has_receipt=false&voided=false") == [s.e_mpesa.pk]  # the ones to chase
    assert got(f"date_from={today - timedelta(days=1)}") == sorted([s.e_mpesa.pk, s.e_void.pk, s.e_bank.pk])
    assert got(f"date_to={today - timedelta(days=1)}") == [s.e_old.pk]
    assert got(f"date_from={today - timedelta(days=10)}&date_to={today - timedelta(days=10)}") == [s.e_old.pk]
    assert got("payee=juma") == sorted([s.e_old.pk, s.e_void.pk])
    assert got("payee=%20%20JUMA%20%20hardware%20") == sorted([s.e_old.pk, s.e_void.pk])
    assert got("payee=nobody") == []
    assert got("category=999999") == []


@pytest.mark.parametrize("query, field", [
    ("category=abc", "category"), ("category=1.5", "category"), ("category=%C2%B2", "category"),
    ("method=bitcoin", "method"), ("method=opening_balance", "method"),
    ("voided=yes", "voided"), ("voided=1", "voided"), ("has_receipt=maybe", "has_receipt"),
    ("has_receipt=True", "has_receipt"),
    ("date_from=2027-13-01", "date_from"), ("date_to=31/01/2027", "date_to"), ("date_from=20270101", "date_from"),
    ("date_from=2027-02-01&date_to=2027-01-01", "date_to"), ("payee=" + "x" * 101, "payee"),
])
def test_junk_filters_are_400(ledger, query, field):
    for path in (API, f"{API}summary/"):
        res = client_for(ledger.bursar).get(f"{path}?{query}")
        assert res.status_code == 400 and field in res.json(), (path, res.json())


def test_summary_counts_open_money_and_missing_receipts(ledger):
    c = client_for(ledger.bursar)
    assert c.get(f"{API}summary/").json() == {
        "count": 4, "open_count": 3, "open_total": "700.00", "voided_count": 1,
        "missing_receipt_count": 1, "missing_receipt_total": "200.00",
    }
    # The same filters as the list.
    assert c.get(f"{API}summary/?category={ledger.repairs.pk}").json() == {
        "count": 1, "open_count": 1, "open_total": "100.00", "voided_count": 0,
        "missing_receipt_count": 0, "missing_receipt_total": "0.00",
    }


def test_summary_of_nothing_is_zero(books):
    assert client_for(books.bursar).get(f"{API}summary/").json() == {
        "count": 0, "open_count": 0, "open_total": "0.00", "voided_count": 0,
        "missing_receipt_count": 0, "missing_receipt_total": "0.00",
    }


def test_expense_list_costs_one_query_whatever_its_length(books, django_assert_max_num_queries):
    users = [books.bursar, books.admin]
    for i in range(12):
        e = spend(books, amount=f"{100 + i}.00", category=[books.kitchen, books.repairs][i % 2])
        if i % 3 == 0:
            e.void(by=users[i % 2], reason="test")
    c = client_for(books.bursar)
    with django_assert_max_num_queries(1):
        res = c.get(API)
    assert len(res.json()) == 12


# ---------------------------------------------------------------- idempotency


FIRST = {"amount": "2500.00", "method": "bank", "reference": "FT26110042", "paid_on": "2026-11-30",
         "payee": "Juma Hardware", "description": "Padlocks", "receipt_url": CLOUD}


def test_a_repeated_idempotency_key_returns_the_first_voucher(books):
    key = {"Idempotency-Key": "exp-7c1f6e2a"}
    first = post(books, headers=key, **FIRST)
    again = post(books, headers=key, **FIRST)
    assert first.status_code == 201 and again.status_code == 200
    assert again.json() == first.json()
    assert Expense.objects.count() == 1


@pytest.mark.parametrize("change", [
    {"category": "repairs"}, {"amount": "2600.00"}, {"method": "cheque"}, {"reference": "FT26110043"},
    {"paid_on": "2026-11-29"}, {"paid_on": None}, {"payee": "Kibe Grocers"}, {"description": "Hinges"},
    {"receipt_url": ""}, {"receipt_url": None},
    {"receipt_url": "https://res.cloudinary.com/njy6wgkg/image/upload/v1/receipts/pv-2.jpg"},
])
def test_an_idempotency_key_replayed_with_any_field_changed_is_refused(books, change):
    key = {"Idempotency-Key": "exp-1"}
    assert post(books, headers=key, **FIRST).status_code == 201
    body = {**FIRST, **change}
    if body.get("category") == "repairs":
        body["category"] = books.repairs.pk
    body = {k: v for k, v in body.items() if v is not None}
    res = post(books, headers=key, **body)
    assert res.status_code == 400, res.json()
    field = next(iter(change))
    assert field in res.json()["idempotency_key"][0]
    assert Expense.objects.count() == 1


def test_an_idempotency_key_replayed_with_the_same_fields_in_another_spelling_is_the_same(books):
    key = {"Idempotency-Key": "exp-2"}
    first = post(books, headers=key, **FIRST).json()
    again = post(books, headers=key, **{**FIRST, "reference": " ft2611 0042 ", "payee": "  Juma   Hardware ",
                                         "description": " Padlocks ", "amount": "2500", "receipt_url": f" {CLOUD} "})
    assert again.status_code == 200 and again.json()["voucher_number"] == first["voucher_number"]


def test_replaying_the_key_of_a_voided_voucher_is_409(books):
    key = {"Idempotency-Key": "exp-3"}
    first = post(books, headers=key, **FIRST).json()
    client_for(books.bursar).post(f"{API}{first['id']}/void/", {"reason": "Wrong amount"}, format="json")
    res = post(books, headers=key, **FIRST)
    assert res.status_code == 409
    assert "voided" in res.json()["idempotency_key"][0] and res.json()["voucher_number"] == first["voucher_number"]
    assert Expense.objects.count() == 1
    assert post(books, headers={"Idempotency-Key": "exp-4"}, **FIRST).status_code == 201


def test_payment_and_expense_keys_are_separate(books):
    # The same key string on a payment and an expense are two different requests, not a replay.
    key = {"Idempotency-Key": "shared-key"}
    pay = client_for(books.bursar).post("/api/finance/payments/", {"student": books.amy.pk, "amount": "5.00",
                                                                     "method": "cash"}, format="json", headers=key)
    assert pay.status_code == 201
    assert post(books, headers=key).status_code == 201


@pytest.mark.parametrize("bad", ["k" * 65, "café"])
def test_a_bad_idempotency_key_is_refused(books, bad):
    res = post(books, headers={"Idempotency-Key": bad})
    assert res.status_code == 400 and "idempotency_key" in res.json()
    assert not Expense.objects.exists()


# ---------------------------------------------------------------- categories API


def names(s, query="", user=None):
    res = client_for(user or s.bursar).get(f"{CATS}{query}")
    assert res.status_code == 200, res.json()
    return [c["name"] for c in res.json() if c["name"] in {"Kitchen", "Repairs", "Old generator fuel", "Fuel"}]


def test_category_list_is_active_only_unless_asked(books):
    assert names(books) == ["Kitchen", "Repairs"]
    assert names(books, "?include_inactive=true") == ["Kitchen", "Old generator fuel", "Repairs"]
    assert names(books, "?include_inactive=false") == ["Kitchen", "Repairs"]
    res = client_for(books.bursar).get(f"{CATS}?include_inactive=yes")
    assert res.status_code == 400 and "include_inactive" in res.json()


def test_each_category_shows_its_expense_count(books):
    spend(books, category=books.repairs)
    spend(books, category=books.repairs).void(by=books.bursar, reason="test")
    rows = {c["name"]: c for c in client_for(books.bursar).get(f"{CATS}?include_inactive=true").json()}
    assert (rows["Repairs"]["expense_count"], rows["Repairs"]["can_delete"]) == (2, False)
    assert (rows["Kitchen"]["expense_count"], rows["Kitchen"]["can_delete"]) == (0, True)
    assert rows["Old generator fuel"]["is_active"] is False


def test_category_list_costs_one_query(books, django_assert_max_num_queries):
    for i in range(5):
        spend(books, category=books.repairs, amount=f"{i + 1}.00")
    c = client_for(books.bursar)
    with django_assert_max_num_queries(1):
        c.get(f"{CATS}?include_inactive=true")


def test_bursar_adds_renames_deactivates_and_reactivates_a_category(books):
    c = client_for(books.bursar)
    res = c.post(CATS, {"name": "  Fuel "}, format="json")
    assert res.status_code == 201, res.json()
    fuel = res.json()
    assert fuel["name"] == "Fuel" and fuel["is_active"] and fuel["expense_count"] == 0 and fuel["can_delete"]
    res = c.patch(f"{CATS}{fuel['id']}/", {"name": "Diesel and petrol"}, format="json")
    assert res.status_code == 200 and res.json()["name"] == "Diesel and petrol"
    assert c.patch(f"{CATS}{fuel['id']}/", {"is_active": False}, format="json").json()["is_active"] is False
    assert fuel["id"] not in [x["id"] for x in c.get(CATS).json()]
    assert post(books, category=fuel["id"]).status_code == 400  # hidden from new entries
    # An inactive category is still reachable by id, so it can be reactivated.
    assert c.get(f"{CATS}{fuel['id']}/").status_code == 200
    assert c.patch(f"{CATS}{fuel['id']}/", {"is_active": True}, format="json").json()["is_active"] is True
    assert post(books, category=fuel["id"]).status_code == 201


def test_a_deactivated_category_still_shows_on_old_expenses(books):
    e = post(books, category=books.repairs.pk).json()
    client_for(books.bursar).patch(f"{CATS}{books.repairs.pk}/", {"is_active": False}, format="json")
    again = client_for(books.bursar).get(f"{API}{e['id']}/").json()
    assert again["category"] == {"id": books.repairs.pk, "name": "Repairs", "is_active": False}
    assert ids(books, f"category={books.repairs.pk}") == [e["id"]]


@pytest.mark.parametrize("name, message", [
    ("", "Give the category a name"), ("   ", "Give the category a name"),
    ("kitchen", 'already a category called "Kitchen"'), (" REPAIRS ", 'already a category called "Repairs"'),
    ("old generator fuel", "reactivate it instead"), ("x" * 81, "81 characters once tidied up; at most 80 fit"),
])
def test_bad_category_names_are_a_400(books, name, message):
    before = ExpenseCategory.objects.count()
    res = client_for(books.bursar).post(CATS, {"name": name}, format="json")
    assert res.status_code == 400 and message in " ".join(res.json()["name"]), res.json()
    assert ExpenseCategory.objects.count() == before


def test_renaming_to_a_case_variant_of_another_category_is_a_400(books):
    res = client_for(books.bursar).patch(f"{CATS}{books.repairs.pk}/", {"name": "KITCHEN"}, format="json")
    assert res.status_code == 400 and '"Kitchen"' in res.json()["name"][0]
    assert ExpenseCategory.objects.get(pk=books.repairs.pk).name == "Repairs"


def test_an_unused_category_is_deleted_a_used_one_is_refused(books):
    c = client_for(books.bursar)
    unused = c.post(CATS, {"name": "Typo catgory"}, format="json").json()
    assert c.delete(f"{CATS}{unused['id']}/").status_code == 204
    e = spend(books, category=books.repairs)
    e.void(by=books.bursar, reason="test")
    res = c.delete(f"{CATS}{books.repairs.pk}/")
    assert res.status_code == 400
    assert "cannot be deleted. Deactivate it instead" in res.json()["category"][0]
    assert ExpenseCategory.objects.filter(pk=books.repairs.pk).exists()


def test_category_input_types_are_checked(books):
    c = client_for(books.bursar)
    assert c.patch(f"{CATS}{books.kitchen.pk}/", {"is_active": "perhaps"}, format="json").status_code == 400
    created = c.patch(f"{CATS}{books.kitchen.pk}/", {"created_at": "2000-01-01T00:00:00Z"}, format="json")
    assert created.status_code == 200 and not created.json()["created_at"].startswith("2000")
    count = c.patch(f"{CATS}{books.kitchen.pk}/", {"expense_count": 99}, format="json").json()
    assert count["expense_count"] == 0


# ---------------------------------------------------------------- concurrency (PostgreSQL)


@pg_only
@pytest.mark.django_db(transaction=True)
def test_parallel_expenses_get_gapless_unique_voucher_numbers(school):
    kitchen = ExpenseCategory.objects.create(name="Kitchen")
    per_thread, threads = 10, 4

    def record(i):
        return [Expense.objects.create(category=kitchen, amount=D(f"{i + 1}.00"), method="cash", payee="P",
                                       description="D", recorded_by=school.bursar).voucher_number
                for _ in range(per_thread)]

    results, errors = run_in_threads(threads, record)
    assert not errors
    year = timezone.localdate().year
    got = sorted(n for batch in results for n in batch)
    assert got == [DocumentSequence.format("PV", year, n) for n in range(1, per_thread * threads + 1)]


@pg_only
@pytest.mark.django_db(transaction=True)
def test_parallel_expenses_with_a_failing_one_leave_no_gap(school):
    """Half the threads try an expense the model refuses after nothing is numbered, half a good
    one; the PV series still has no hole."""
    kitchen = ExpenseCategory.objects.create(name="Kitchen")

    def record(i):
        return Expense.objects.create(category=kitchen, amount=D("0.00" if i % 2 else "5.00"), method="cash",
                                      payee="P", description="D", recorded_by=school.bursar).voucher_number

    results, errors = run_in_threads(6, record)
    assert len(results) == 3 and len(errors) == 3 and all(isinstance(e, ValidationError) for e in errors)
    year = timezone.localdate().year
    assert sorted(results) == [DocumentSequence.format("PV", year, n) for n in (1, 2, 3)]


@pg_only
@pytest.mark.django_db(transaction=True)
def test_two_voids_racing_void_once(school):
    kitchen = ExpenseCategory.objects.create(name="Kitchen")
    e = Expense.objects.create(category=kitchen, amount=D("5.00"), method="cash", payee="P", description="D",
                               recorded_by=school.bursar)

    def void(i):
        Expense.objects.get(pk=e.pk).void(by=school.bursar, reason=f"racer {i}")
        return i

    results, errors = run_in_threads(4, void)
    assert len(results) == 1, (results, errors)
    assert len(errors) == 3 and all(isinstance(x, ValidationError) and "already void" in str(x) for x in errors)
    e.refresh_from_db()
    assert e.void_reason == f"racer {results[0]}"


@pg_only
@pytest.mark.django_db(transaction=True)
def test_a_double_submit_with_one_idempotency_key_creates_one_voucher(school):
    kitchen = ExpenseCategory.objects.create(name="Kitchen")

    def record(i):
        return client_for(school.bursar).post(
            API, {"category": kitchen.pk, "amount": "750.00", "method": "cash", "payee": "P", "description": "D"},
            format="json", headers={"Idempotency-Key": "double-click-exp"})

    results, errors = run_in_threads(4, record)
    assert not errors
    assert sorted(r.status_code for r in results) == [200, 200, 200, 201]
    assert len({r.json()["voucher_number"] for r in results}) == 1
    assert Expense.objects.count() == 1
    assert DocumentSequence.objects.get(prefix="PV").last_value == 1


@pg_only
@pytest.mark.django_db(transaction=True)
def test_two_bursars_adding_one_category_in_different_case_add_it_once(school):
    def add(i):
        return ExpenseCategory.objects.create(name=["Fuel", "fuel", "FUEL", " Fuel "][i]).name

    results, errors = run_in_threads(4, add)
    assert len(results) == 1, (results, errors)
    assert len(errors) == 3 and all(isinstance(e, ValidationError) and "already a category" in str(e) for e in errors)
    assert ExpenseCategory.objects.filter(name__iexact="fuel").count() == 1


# ---------------------------------------------------------------- critic round 1 regressions


# D1: names that GROW under NFKC (a pasted ellipsis, Arabic ligatures, unit symbols) were
# measured raw, then normalised, then reached the 80-character column too long: HTTP 500.
GROWING_NAMES = [pytest.param("A" * 79 + "…", id="ellipsis"), pytest.param("ﷺ" * 80, id="ligature"),
                 pytest.param("㎒" * 30, id="unit-symbol")]


@pytest.mark.parametrize("name", GROWING_NAMES)
def test_a_category_name_that_grows_when_tidied_is_a_400_on_create(books, name):
    res = client_for(books.bursar).post(CATS, {"name": name}, format="json")
    assert res.status_code == 400, res.status_code
    assert "at most 80 fit" in res.json()["name"][0]


@pytest.mark.parametrize("name", GROWING_NAMES)
def test_a_category_name_that_grows_when_tidied_is_a_400_on_rename(books, name):
    res = client_for(books.bursar).patch(f"{CATS}{books.kitchen.pk}/", {"name": name}, format="json")
    assert res.status_code == 400, res.status_code
    assert "at most 80 fit" in res.json()["name"][0]
    assert ExpenseCategory.objects.get(pk=books.kitchen.pk).name == "Kitchen"


@pytest.mark.django_db
def test_a_name_that_fits_once_tidied_is_kept_and_normalising_is_idempotent(books):
    c = ExpenseCategory.objects.create(name="A" * 77 + "…")  # 77 + "..." = 80
    assert c.name == "A" * 77 + "..."
    before = c.name
    c.normalise()
    assert c.name == before


# D3: invisible characters (zero-width space, byte-order mark, soft hyphen, word joiner) made
# visually identical duplicate categories.
INVISIBLE_KITCHENS = ["Kit​chen", "﻿Kitchen", "Kit­chen", "Kitchen⁠", "KIT‍CHEN"]


@pytest.mark.parametrize("name", INVISIBLE_KITCHENS)
def test_an_invisible_character_does_not_make_a_new_category(books, name):
    res = client_for(books.bursar).post(CATS, {"name": name}, format="json")
    assert res.status_code == 400 and '"Kitchen"' in res.json()["name"][0], res.json()


@pytest.mark.parametrize("name", INVISIBLE_KITCHENS)
def test_an_invisible_character_does_not_rename_into_a_duplicate(books, name):
    res = client_for(books.bursar).patch(f"{CATS}{books.repairs.pk}/", {"name": name}, format="json")
    assert res.status_code == 400 and '"Kitchen"' in res.json()["name"][0], res.json()


@pytest.mark.django_db
def test_category_names_are_stored_without_invisible_characters(books):
    assert ExpenseCategory.objects.create(name="﻿School​ trips­").name == "School trips"
    with pytest.raises(ValidationError, match="Give the category a name"):
        ExpenseCategory.objects.create(name="​﻿⁠")


# D5: payee (and description) kept invisible characters, so "Ju​ma" never matched ?payee=juma.


def test_payee_and_description_are_stored_without_invisible_characters_and_found(books):
    res = post(books, payee="Ju​ma ﻿Hard­ware", description="Two⁠ pad​locks\n for\tstore")
    assert res.status_code == 201, res.json()
    # Description keeps its line break (owner decision 2026-12-04, critic round 2 L2); each line tidied.
    assert res.json()["payee"] == "Juma Hardware" and res.json()["description"] == "Two padlocks\nfor store"
    assert ids(books, "payee=juma") == [res.json()["id"]]
    assert ids(books, "payee=ju%E2%80%8Bma") == [res.json()["id"]]  # a pasted search term is tidied too


def test_an_itemised_description_keeps_its_lines(books):
    """Owner decision 2026-12-04 (critic round 2 L2): an expense can never be edited, so line
    breaks are kept; Windows/Mac/Unicode line endings become "\\n", blank runs become one."""
    raw = "\r\n  2 padlocks \r\n1​ hasp\r\r\n\n\nlabour  (Juma) \n\n"
    res = post(books, description=raw)
    assert res.status_code == 201, res.json()
    assert res.json()["description"] == "2 padlocks\n1 hasp\n\nlabour\n(Juma)"
    assert Expense.objects.get(pk=res.json()["id"]).description == "2 padlocks\n1 hasp\n\nlabour\n(Juma)"


@pytest.mark.parametrize("raw", [
    "a\nb", "\n\n", "x\r\ny\rz", "e​́\nΐ", " p\u0085q\x0bv\x0cw", " \t\n ​ \n", "ﷺ\n…",
])
def test_normalising_a_multiline_description_twice_changes_nothing(raw):
    once = normalise_multiline_text(raw)
    assert normalise_multiline_text(once) == once
    assert "\r" not in once and not once.startswith("\n") and not once.endswith("\n")


def test_a_description_of_only_line_breaks_is_blank(books):
    res = post(books, description="\n ​\r\n\t\n")
    assert res.status_code == 400 and "description" in res.json()


def test_a_payee_search_padded_with_blanks_is_never_silently_dropped(books):
    """Critic round 2 L1: the raw term was cut before tidying, so 401 spaces + "juma" tidied to
    "" and the filter vanished: 200 with every expense. Now it is a 400, never all rows."""
    post(books, payee="Juma Hardware")
    post(books, payee="Nairobi Water")
    padded = "%20" * 401 + "juma"
    res = client_for(books.bursar).get(f"{API}?payee={padded}")
    assert res.status_code == 400 and "at most" in str(res.json()["payee"])
    res = client_for(books.bursar).get(f"{API}summary/?payee={padded}")
    assert res.status_code == 400
    assert len(ids(books, "payee=" + "%20" * 50 + "juma")) == 1  # modest padding still finds Juma


@pytest.mark.parametrize("field, raw", [("payee", "…" * 200), ("description", "㎒" * 500)],
                         ids=["payee", "description"])
def test_a_payee_or_description_that_grows_when_tidied_is_a_400_not_a_500(books, field, raw):
    res = post(books, **{field: raw})
    assert res.status_code == 400 and field in res.json(), res.status_code


@pytest.mark.parametrize("url", [
    "https://evil.com\\@res.cloudinary.com/x.jpg",  # a browser opens evil.com
    "https://user:pw@res.cloudinary.com/x.jpg",     # credentials stored and shown
    "https://evil.com%5C@res.cloudinary.com/x.jpg",
    "https://evil.com\t@res.cloudinary.com/x.jpg",
], ids=["backslash-userinfo", "credentials", "encoded-backslash", "tab"])
def test_a_receipt_url_a_browser_could_open_on_another_host_is_a_400(books, url):
    res = post(books, receipt_url=url)
    assert res.status_code == 400 and "receipt_url" in res.json(), res.status_code
    assert not Expense.objects.exists()


@pg_only
@pytest.mark.django_db(transaction=True)
def test_deleting_a_category_while_an_expense_is_recorded_in_it_is_never_a_500(school):
    """D4: DELETE of an unused category raced a POST of the first expense in it; the insert
    failed at commit on the foreign key (500). Both now lock the category row, so the loser
    gets a clean 400 and the books stay consistent."""
    for round_ in range(6):
        cat = ExpenseCategory.objects.create(name=f"Race {round_}")

        def act(i):
            c = client_for(school.bursar)
            c.raise_request_exception = False
            if i == 0:
                return "delete", c.delete(f"{CATS}{cat.pk}/").status_code
            return "post", c.post(API, {"category": cat.pk, "amount": "5.00", "method": "cash", "payee": "P",
                                        "description": "D"}, format="json").status_code

        results, errors = run_in_threads(2, act)
        assert not errors, errors
        got = dict(results)
        assert got in ({"delete": 204, "post": 400}, {"delete": 400, "post": 201}), got
        exists = ExpenseCategory.objects.filter(pk=cat.pk).exists()
        assert exists == (got["post"] == 201)
        assert Expense.objects.filter(category_id=cat.pk).count() == (1 if exists else 0)


@pytest.mark.django_db
def test_an_expense_in_a_category_deleted_meanwhile_is_a_400(books):
    gone = ExpenseCategory.objects.create(name="Gone")
    e = Expense(category=gone, amount=D("5.00"), method="cash", payee="P", description="D", recorded_by=books.bursar)
    ExpenseCategory.objects.filter(pk=gone.pk).delete()
    with pytest.raises(ValidationError, match="no longer exists"):
        e.save()
    assert not DocumentSequence.objects.filter(prefix="PV").exists()


# D6: text fields coerced non-strings ({"name": 5} -> "5", void {"reason": 5}); a reason of only
# invisible characters counted as given.


@pytest.mark.parametrize("value", [5, 1.5, True, ["Fuel"], {"x": 1}], ids=["int", "float", "bool", "list", "dict"])
def test_a_category_name_must_be_text(books, value):
    c = client_for(books.bursar)
    assert c.post(CATS, {"name": value}, format="json").status_code == 400
    res = c.patch(f"{CATS}{books.kitchen.pk}/", {"name": value}, format="json")
    assert res.status_code == 400 and "name" in res.json()
    assert ExpenseCategory.objects.get(pk=books.kitchen.pk).name == "Kitchen"


@pytest.mark.parametrize("field", ["payee", "description", "reference", "receipt_url"])
def test_expense_text_fields_must_be_text(books, field):
    res = post(books, **{field: 12345})
    assert res.status_code == 400 and field in res.json(), res.json()
    assert not Expense.objects.exists()


@pytest.mark.parametrize("reason", [5, True, ["x"], "​", "﻿ ⁠", "­"],
                         ids=["int", "bool", "list", "zero-width", "bom-joiner", "soft-hyphen"])
def test_an_expense_void_reason_must_be_real_text(books, reason):
    e = post(books).json()
    res = client_for(books.bursar).post(f"{API}{e['id']}/void/", {"reason": reason}, format="json")
    assert res.status_code == 400, res.json()
    assert Expense.objects.get().voided_at is None


@pytest.mark.parametrize("reason", [5, "​"], ids=["int", "zero-width"])
def test_a_payment_void_reason_must_be_real_text_too(books, reason):
    pay = client_for(books.bursar).post("/api/finance/payments/", {"student": books.amy.pk, "amount": "5.00",
                                                                     "method": "cash"}, format="json").json()
    res = client_for(books.bursar).post(f"/api/finance/payments/{pay['id']}/void/", {"reason": reason}, format="json")
    assert res.status_code == 400, res.json()
    assert Payment.objects.get().voided_at is None


@pytest.mark.django_db
def test_invisible_only_void_reasons_are_blank_at_the_model_too(books):
    e = spend(books)
    p = Payment.objects.create(student=books.amy, amount=D("5"), method="cash", received_by=books.bursar)
    Invoice.objects.generate_for_term(books.t1, issued_by=books.bursar)
    inv = Invoice.objects.first()
    for row in (e, p, inv):
        with pytest.raises(ValidationError, match="why"):
            row.void(by=books.bursar, reason="​﻿")
    # A valid reason is stored exactly as before (trimmed only).
    e.void(by=books.bursar, reason="  Paid  twice ")
    assert e.void_reason == "Paid  twice"


@pytest.mark.django_db
def test_invisible_only_payee_counts_as_blank(books):
    with pytest.raises(ValidationError, match="Enter who was paid"):
        spend(books, payee="​﻿")
