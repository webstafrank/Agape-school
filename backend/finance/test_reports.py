"""Finance reports: cashbook (payments and expenses by period) and balances & arrears.

Every expected figure is hand-computed in the comments next to it, with cents, and compared as
exact Decimal strings. Owner decisions (2026-12-06): periods day/week/month/term/year, next unit
down, weeks Monday-Sunday, arrears = still owed on terms before the selected one, CSV + print.
"""
import csv
import io
from datetime import date
from decimal import Decimal

import pytest
from django.db import connection
from django.db.models import QuerySet
from django.test.utils import CaptureQueriesContext

from school.models import Term

from .conftest import client_for
from .ledger import statement
from .models import Expense, ExpenseCategory, Invoice, Payment
from .reports import Period, period_for

D = Decimal
TODAY = date(2028, 6, 30)  # the fixture's terms are 2027-2028; payments cannot be dated in the future
CASHBOOK = "/api/finance/reports/cashbook/"
BALANCES = "/api/finance/reports/balances/"


@pytest.fixture(autouse=True)
def pinned_today(monkeypatch):
    """"Today" is TODAY; localdate(some_datetime) still converts as usual."""
    from django.utils import timezone
    real = timezone.localdate
    monkeypatch.setattr(timezone, "localdate", lambda value=None, timezone=None: TODAY if value is None
                        else real(value, timezone))


def pay(school, student, amount, on, method="cash", reference=""):
    refs = {"mpesa": "QWE1234567", "bank": "BNK-" + str(on), "cheque": "000123"}
    return Payment.objects.create(student=student, amount=D(amount), method=method, paid_on=on,
                                  reference=reference or refs.get(method, ""), received_by=school.bursar)


def spend(school, category, amount, on, payee="Juma Hardware", method="cash"):
    return Expense.objects.create(category=category, amount=D(amount), method=method, paid_on=on, payee=payee,
                                  description="Test", recorded_by=school.bursar,
                                  reference="" if method == "cash" else "QWE7654321")


def opening_balance(school, student, amount, on):
    """Migrated FeeRecord money. Only the migration writes this method (Payment.clean refuses it,
    the manager refuses bulk inserts); a plain QuerySet stands in for its historical-model insert."""
    return QuerySet(model=Payment).bulk_create([Payment(
        receipt_number=f"RCT-{on.year}-09999", student=student, amount=D(amount), method="opening_balance",
        paid_on=on, received_by=school.bursar, note="FeeRecord")])[0]


def bursar_only():
    """A fresh school: one bursar, no terms at all."""
    from django.contrib.auth import get_user_model
    return get_user_model().objects.create_user(username="BURSAR-X", password="pw-not-real-123", role="bursar")


def get(client, url, **params):
    res = client.get(url, params)
    assert res.status_code == 200, res.content
    return res.json()


@pytest.fixture
def feb(school):
    """February 2027 with entries on and just outside both edges, a void of each, and an opening balance."""
    s = school
    s.stationery = ExpenseCategory.objects.create(name="Test stationery")
    s.repairs = ExpenseCategory.objects.create(name="Test repairs")
    pay(s, s.amy, "5000.25", date(2027, 2, 1))                    # Mon, first day
    pay(s, s.ben, "3000.00", date(2027, 2, 14), method="mpesa")   # Sun
    pay(s, s.cal, "1000.00", date(2027, 2, 28), method="bank")    # Sun, last day
    pay(s, s.amy, "999.00", date(2027, 2, 10)).void(by=s.bursar, reason="Wrong child")
    pay(s, s.ben, "7.00", date(2027, 1, 31))                      # outside, day before
    pay(s, s.ben, "11.00", date(2027, 3, 1))                      # outside, day after
    opening_balance(s, s.cal, "4500.00", date(2027, 2, 3))
    spend(s, s.stationery, "1200.10", date(2027, 2, 1))
    spend(s, s.repairs, "800.00", date(2027, 2, 28), method="mpesa")
    spend(s, s.repairs, "500.00", date(2027, 2, 15)).void(by=s.bursar, reason="Duplicate")
    spend(s, s.stationery, "13.00", date(2027, 3, 1))             # outside
    return s


# ---------------------------------------------------------------------------- periods


@pytest.mark.parametrize("kind, anchor, start, end", [
    ("day", date(2027, 2, 14), date(2027, 2, 14), date(2027, 2, 14)),
    ("week", date(2027, 2, 14), date(2027, 2, 8), date(2027, 2, 14)),      # Sunday belongs to the week before
    ("week", date(2027, 2, 15), date(2027, 2, 15), date(2027, 2, 21)),     # Monday starts one
    ("week", date(2027, 1, 1), date(2026, 12, 28), date(2027, 1, 3)),      # across a year end
    ("month", date(2027, 2, 14), date(2027, 2, 1), date(2027, 2, 28)),
    ("month", date(2028, 2, 3), date(2028, 2, 1), date(2028, 2, 29)),      # leap year
    ("month", date(2027, 12, 31), date(2027, 12, 1), date(2027, 12, 31)),
    ("year", date(2027, 6, 30), date(2027, 1, 1), date(2027, 12, 31)),
])
def test_period_ranges_are_inclusive_and_right(kind, anchor, start, end):
    p = period_for(kind, anchor=anchor)
    assert (p.start, p.end) == (start, end)


@pytest.mark.parametrize("kind, anchor, count, first, last", [
    ("day", date(2027, 2, 14), 1, (date(2027, 2, 14),) * 2, (date(2027, 2, 14),) * 2),
    ("week", date(2027, 2, 14), 7, (date(2027, 2, 8),) * 2, (date(2027, 2, 14),) * 2),
    ("month", date(2028, 2, 1), 29, (date(2028, 2, 1),) * 2, (date(2028, 2, 29),) * 2),
    ("year", date(2027, 5, 5), 12, (date(2027, 1, 1), date(2027, 1, 31)), (date(2027, 12, 1), date(2027, 12, 31))),
])
def test_buckets_are_the_next_unit_down_with_no_gap_or_overlap(kind, anchor, count, first, last):
    buckets = period_for(kind, anchor=anchor).buckets()
    assert len(buckets) == count
    assert (buckets[0].start, buckets[0].end) == first and (buckets[-1].start, buckets[-1].end) == last
    for a, b in zip(buckets, buckets[1:]):
        assert (b.start - a.end).days == 1


@pytest.mark.django_db
def test_term_buckets_are_monday_weeks_clipped_to_the_term(school):
    # Term 1 2027: Tue 5 Jan to Fri 2 Apr. First week Tue 5 - Sun 10 Jan, last Mon 29 Mar - Fri 2 Apr.
    buckets = period_for("term", term=school.t1).buckets()
    assert (buckets[0].start, buckets[0].end) == (date(2027, 1, 5), date(2027, 1, 10))
    assert (buckets[-1].start, buckets[-1].end) == (date(2027, 3, 29), date(2027, 4, 2))
    assert len(buckets) == 13  # 6 days + 11 full weeks (11 Jan - 28 Mar) + 5 days
    assert all(b.start.weekday() == 0 for b in buckets[1:])
    assert sum((b.end - b.start).days + 1 for b in buckets) == (date(2027, 4, 2) - date(2027, 1, 5)).days + 1


def test_a_term_that_starts_on_a_monday_and_ends_on_a_sunday_has_only_full_weeks():
    t = Term(pk=1, year=2027, name="term-3", start_date=date(2027, 9, 6), end_date=date(2027, 9, 19))
    buckets = Period("term", t.start_date, t.end_date, "T3", t).buckets()
    assert [(b.start, b.end) for b in buckets] == [(date(2027, 9, 6), date(2027, 9, 12)),
                                                  (date(2027, 9, 13), date(2027, 9, 19))]


# ---------------------------------------------------------------------------- cashbook


@pytest.mark.django_db
def test_month_totals_are_exact_and_exclude_voids_opening_balances_and_neighbours(feb):
    data = get(client_for(feb.bursar), CASHBOOK, period="month", date="2027-02-14")
    assert (data["start"], data["end"], data["label"]) == ("2027-02-01", "2027-02-28", "February 2027")
    # In: 5000.25 + 3000.00 + 1000.00 = 9000.25. The void 999.00, the 7.00 / 11.00 outside and
    # the 4500.00 opening balance are not money in.
    assert data["money_in"]["total"] == "9000.25" and data["money_in"]["count"] == 3
    assert {m["method"]: (m["total"], m["count"]) for m in data["money_in"]["by_method"]} == {
        "cash": ("5000.25", 1), "mpesa": ("3000.00", 1), "bank": ("1000.00", 1), "cheque": ("0.00", 0)}
    # Out: 1200.10 + 800.00 = 2000.10 (void 500.00 and the 13.00 on 1 March are not).
    assert data["money_out"]["total"] == "2000.10" and data["money_out"]["count"] == 2
    assert [(c["name"], c["total"]) for c in data["money_out"]["by_category"]] == [
        ("Test stationery", "1200.10"), ("Test repairs", "800.00")]  # largest first
    assert {m["method"]: m["total"] for m in data["money_out"]["by_method"]} == {
        "cash": "1200.10", "mpesa": "800.00", "bank": "0.00", "cheque": "0.00"}
    assert data["net"] == "7000.15"  # 9000.25 - 2000.10
    assert data["opening_balances"] == {"total": "4500.00", "count": 1}
    assert data["voided"] == {"payments": 1, "expenses": 1}
    # Per day; the days add up exactly to the month.
    assert len(data["breakdown"]) == 28
    first, last = data["breakdown"][0], data["breakdown"][-1]
    assert (first["start"], first["money_in"], first["money_out"], first["net"]) == \
        ("2027-02-01", "5000.25", "1200.10", "3800.15")
    assert (last["start"], last["money_in"], last["money_out"], last["net"]) == \
        ("2027-02-28", "1000.00", "800.00", "200.00")
    assert sum(D(b["money_in"]) for b in data["breakdown"]) == D("9000.25")
    assert sum(D(b["money_out"]) for b in data["breakdown"]) == D("2000.10")
    assert data["transactions"] is None
    assert data["previous"] == {"date": "2027-01-01"} and data["next"] == {"date": "2027-03-01"}


@pytest.mark.django_db
def test_week_runs_monday_to_sunday(feb):
    # 14 Feb 2027 is a Sunday: week Mon 8 - Sun 14 Feb. Ben's 3000.00 M-Pesa on the 14th is in;
    # the void 999.00 on the 10th is not; the void expense on Mon 15th is next week anyway.
    data = get(client_for(feb.bursar), CASHBOOK, period="week", date="2027-02-14")
    assert (data["start"], data["end"]) == ("2027-02-08", "2027-02-14")
    assert (data["money_in"]["total"], data["money_out"]["total"], data["net"]) == ("3000.00", "0.00", "3000.00")
    assert [b["start"] for b in data["breakdown"]] == [f"2027-02-{d:02d}" for d in range(8, 15)]
    assert data["previous"] == {"date": "2027-02-01"} and data["next"] == {"date": "2027-02-15"}


@pytest.mark.django_db
def test_week_across_a_year_end(school):
    pay(school, school.amy, "100.10", date(2026, 12, 28))  # Monday: in
    pay(school, school.amy, "200.20", date(2027, 1, 3))    # Sunday: in
    pay(school, school.amy, "400.00", date(2027, 1, 4))    # next Monday: out
    pay(school, school.amy, "800.00", date(2026, 12, 27))  # Sunday before: out
    data = get(client_for(school.bursar), CASHBOOK, period="week", date="2027-01-01")
    assert (data["start"], data["end"], data["money_in"]["total"]) == ("2026-12-28", "2027-01-03", "300.30")


@pytest.mark.django_db
def test_day_lists_every_transaction_with_voids_marked(feb):
    pay(feb, feb.cal, "250.00", date(2027, 2, 1), method="cheque").void(by=feb.bursar, reason="Bounced")
    data = get(client_for(feb.bursar), CASHBOOK, period="day", date="2027-02-01")
    assert (data["money_in"]["total"], data["money_out"]["total"], data["net"]) == ("5000.25", "1200.10", "3800.15")
    assert len(data["breakdown"]) == 1 and data["breakdown"][0]["money_in"] == "5000.25"
    rows = [(t["kind"], t["party"], t["money_in"], t["money_out"], t["voided"]) for t in data["transactions"]]
    assert rows == [("payment", "Amy", "5000.25", None, False), ("expense", "Juma Hardware", None, "1200.10", False),
                    ("payment", "Cal", "250.00", None, True)]
    assert data["transactions"][0]["number"].startswith("RCT-2027-")
    assert data["transactions"][1]["number"].startswith("PV-2027-")
    assert data["voided"]["payments"] == 1


@pytest.mark.django_db
def test_term_period_uses_the_term_dates_and_weekly_buckets(school):
    pay(school, school.amy, "1.00", date(2027, 1, 4))       # day before term: out
    pay(school, school.amy, "1000.50", date(2027, 1, 5))    # first day
    pay(school, school.ben, "2000.25", date(2027, 4, 2))    # last day
    pay(school, school.ben, "4.00", date(2027, 4, 3))       # day after: out
    data = get(client_for(school.bursar), CASHBOOK, period="term", term=school.t1.pk)
    assert (data["start"], data["end"], data["label"]) == ("2027-01-05", "2027-04-02", "Term 1 2027")
    assert data["money_in"]["total"] == "3000.75"
    assert data["term"] == {"id": school.t1.pk, "label": "Term 1 2027"}
    assert len(data["breakdown"]) == 13
    assert data["breakdown"][0]["money_in"] == "1000.50" and data["breakdown"][-1]["money_in"] == "2000.25"
    assert data["breakdown"][0]["label"] == "Week 1: 5 Jan to 10 Jan"
    assert data["previous"] is None
    assert data["next"] == {"term": school.t2.pk, "label": "Term 2 2027"}


@pytest.mark.django_db
def test_year_is_split_by_month(feb):
    pay(feb, feb.amy, "0.01", date(2027, 12, 31))
    data = get(client_for(feb.bursar), CASHBOOK, period="year", date="2027-07-01")
    assert (data["start"], data["end"]) == ("2027-01-01", "2027-12-31")
    by_month = {b["label"]: (b["money_in"], b["money_out"]) for b in data["breakdown"]}
    assert len(by_month) == 12
    assert by_month["January 2027"] == ("7.00", "0.00")
    assert by_month["February 2027"] == ("9000.25", "2000.10")
    assert by_month["March 2027"] == ("11.00", "13.00")
    assert by_month["December 2027"] == ("0.01", "0.00")
    # 7.00 + 9000.25 + 11.00 + 0.01 = 9018.26 in; 2000.10 + 13.00 = 2013.10 out.
    assert (data["money_in"]["total"], data["money_out"]["total"], data["net"]) == ("9018.26", "2013.10", "7005.16")


@pytest.mark.django_db
def test_defaults_are_this_month_and_the_current_term(school, monkeypatch):
    from django.utils import timezone
    monkeypatch.setattr(timezone, "localdate", lambda value=None, timezone=None: date(2027, 5, 20))
    data = get(client_for(school.bursar), CASHBOOK)
    assert (data["period"], data["start"], data["end"]) == ("month", "2027-05-01", "2027-05-31")
    # No term is flagged current: the term running on 20 May 2027 is Term 2.
    assert get(client_for(school.bursar), CASHBOOK, period="term")["term"]["id"] == school.t2.pk
    Term.objects.filter(pk=school.t1.pk).update(is_current=True)
    assert get(client_for(school.bursar), CASHBOOK, period="term")["term"]["id"] == school.t1.pk


@pytest.mark.django_db
@pytest.mark.parametrize("params, field", [
    ({"period": "fortnight"}, "period"),
    ({"date": "2027-13-01"}, "date"),
    ({"date": "14/02/2027"}, "date"),
    ({"date": "2027-W01-1"}, "date"),
    ({"date": "20270201xx"}, "date"),
    ({"date": "1999-12-31"}, "date"),
    ({"date": "2101-01-01"}, "date"),
    ({"period": "term", "term": "99999"}, "term"),
    ({"period": "term", "term": "abc"}, "term"),
    ({"period": "term", "term": "²"}, "term"),
])
def test_bad_cashbook_input_is_a_400_naming_the_field(school, params, field):
    res = client_for(school.bursar).get(CASHBOOK, params)
    assert res.status_code == 400 and field in res.json(), res.content


@pytest.mark.django_db
def test_term_period_with_no_terms_at_all_is_a_400(db):
    res = client_for(bursar_only()).get(CASHBOOK, {"period": "term"})
    assert res.status_code == 400 and "term" in res.json()


@pytest.mark.django_db
def test_admin_reads_the_same_cashbook_as_the_bursar(feb):
    params = {"period": "month", "date": "2027-02-01"}
    assert get(client_for(feb.admin), CASHBOOK, **params) == get(client_for(feb.bursar), CASHBOOK, **params)


# ---------------------------------------------------------------------------- CSV


def read_csv(res):
    assert res["Content-Type"].startswith("text/csv")
    body = res.content.decode("utf-8")
    assert body.startswith("﻿")  # BOM, so Excel reads the file as UTF-8
    return list(csv.reader(io.StringIO(body[1:])))


@pytest.mark.django_db
def test_cashbook_csv_has_the_same_figures_as_the_json(feb):
    res = client_for(feb.bursar).get(CASHBOOK, {"period": "month", "date": "2027-02-01", "format": "csv"})
    assert res.status_code == 200
    assert res["Content-Disposition"] == 'attachment; filename="payments-expenses-month-2027-02-01.csv"'
    rows = read_csv(res)
    assert rows[1] == ["Period", "February 2027", "From", "2027-02-01", "To", "2027-02-28"]
    assert ["Money in", "9000.25", "3 payments"] in rows
    assert ["Money out", "2000.10", "2 expenses"] in rows
    assert ["Net (money in minus money out)", "7000.15"] in rows
    assert ["Opening balances (migrated, not money in)", "4500.00", "1"] in rows
    assert ["Total", "2027-02-01", "2027-02-28", "9000.25", "2000.10", "7000.15"] in rows
    start = rows.index(["Breakdown", "From", "To", "Money in", "Money out", "Net"]) + 1
    assert len(rows[start:-1]) == 28


@pytest.mark.django_db
def test_day_csv_lists_transactions_and_the_money_columns_sum_to_the_totals(feb):
    rows = read_csv(client_for(feb.bursar).get(CASHBOOK, {"period": "day", "date": "2027-02-10", "format": "csv"}))
    header = rows.index(["Date", "Type", "Number", "Student or payee", "Admission no.", "Category", "Method",
                         "Reference", "Money in", "Money out", "Status"])
    (void,) = rows[header + 1:]
    assert (void[8], void[9], void[10]) == ("", "", "Void 999.00")  # listed, but in no money column


@pytest.mark.django_db
def test_csv_neutralises_formulas_in_typed_text_but_not_negative_money(school):
    cat = ExpenseCategory.objects.create(name="+Sneaky category")
    spend(school, cat, "50.00", date(2027, 2, 1), payee='=HYPERLINK("http://evil.example","x")')
    rows = read_csv(client_for(school.bursar).get(CASHBOOK, {"period": "day", "date": "2027-02-01", "format": "csv"}))
    (expense,) = [r for r in rows if len(r) > 1 and r[1] == "Expense"]
    assert expense[3] == "'=HYPERLINK(\"http://evil.example\",\"x\")"
    assert expense[5] == "'+Sneaky category"
    assert ["Net (money in minus money out)", "-50.00"] in rows  # money is a number, never prefixed


@pytest.mark.django_db
def test_csv_works_with_the_accept_header_the_portal_sends(feb):
    """The browser asks for "text/csv, application/json" (frontend lib/api.ts apiDownload).
    DRF answers a format=csv request whose Accept lists only JSON with 406, which no test
    client caught because it sends no Accept header at all."""
    c = client_for(feb.bursar)
    params = {"period": "month", "date": "2027-02-01", "format": "csv"}
    res = c.get(CASHBOOK, params, HTTP_ACCEPT="text/csv, application/json")
    assert res.status_code == 200 and ["Money in", "9000.25", "3 payments"] in read_csv(res)
    bad = c.get(CASHBOOK, {**params, "period": "fortnight"}, HTTP_ACCEPT="text/csv, application/json")
    assert bad.status_code == 400 and "period" in bad.json()
    assert c.get(CASHBOOK, params, HTTP_ACCEPT="application/json").status_code == 406  # why the header matters


@pytest.mark.django_db
def test_an_error_asked_for_as_csv_is_still_json(school):
    res = client_for(school.bursar).get(CASHBOOK, {"period": "fortnight", "format": "csv"})
    assert res.status_code == 400 and res["Content-Type"].startswith("application/json")
    assert "period" in res.json()


@pytest.mark.django_db
def test_csv_is_refused_to_staff_and_students_too(school):
    for user in (school.teacher, school.amy):
        assert client_for(user).get(CASHBOOK, {"format": "csv"}).status_code == 403
        assert client_for(user).get(BALANCES, {"format": "csv"}).status_code == 403


# ---------------------------------------------------------------------------- balances & arrears


@pytest.fixture
def accounts(school):
    """Two terms invoiced, payments allocated oldest debt first.

    Term 1 2027: Grade 4 = 18500.00 + 1250.50 = 19750.50; Grade 7 = 24000.00.
    Term 2 2027: Grade 4 = 20000.00; Grade 7 not priced (Cal gets no Term 2 invoice).
      Amy (G4 Blue) pays 25000.00: Term 1 19750.50 paid, Term 2 5249.50 paid, 14750.50 owed.
      Ben (G4 Red)  pays 2000.00, voided: owes 19750.50 (arrears from Term 2's view) + 20000.00.
      Cal (G7)      pays 30000.00: Term 1 24000.00 paid, 6000.00 credit.
      Dan (G4 Red)  Term 1 invoice voided, then left school: no live invoice, balance 0.
      Eve (G4 Blue) owes Term 1 19750.50 and has left school (inactive): still listed.
    """
    s = school
    s.dan = s.student("S-DAN", s.g4_red, first_name="Dan")
    s.eve = s.student("S-EVE", s.g4_blue, first_name="Eve")
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar)
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    Invoice.objects.get(student=s.dan, term=s.t1).void(by=s.bursar, reason="Never joined")
    type(s.eve).objects.filter(pk=s.eve.pk).update(is_active=False)
    type(s.dan).objects.filter(pk=s.dan.pk).update(is_active=False)
    Invoice.objects.generate_for_term(s.t2, issued_by=s.bursar)  # active Grade 4: Amy and Ben
    pay(s, s.amy, "25000.00", date(2027, 5, 10))
    pay(s, s.ben, "2000.00", date(2027, 5, 11)).void(by=s.bursar, reason="Bounced")
    pay(s, s.cal, "30000.00", date(2027, 2, 1), method="bank")
    return s


def by_name(data):
    return {r["student"]["name"]: r for r in data["rows"]}


FIGURES = ("billed", "paid", "term_outstanding", "arrears", "later", "credit", "balance")


@pytest.mark.django_db
def test_balances_seen_from_term_2_split_arrears_from_this_term(accounts):
    data = get(client_for(accounts.bursar), BALANCES, term=accounts.t2.pk)
    rows = by_name(data)
    assert set(rows) == {"Amy", "Ben", "Cal", "Dan", "Eve"}
    fig = {n: tuple(r[f] for f in FIGURES) for n, r in rows.items()}
    assert fig["Amy"] == ("20000.00", "5249.50", "14750.50", "0.00", "0.00", "0.00", "14750.50")
    assert fig["Ben"] == ("20000.00", "0.00", "20000.00", "19750.50", "0.00", "0.00", "39750.50")
    assert fig["Cal"] == ("0.00", "0.00", "0.00", "0.00", "0.00", "6000.00", "-6000.00")
    assert fig["Dan"] == ("0.00",) * 7
    assert fig["Eve"] == ("0.00", "0.00", "0.00", "19750.50", "0.00", "0.00", "19750.50")
    assert rows["Eve"]["student"]["is_active"] is False and rows["Amy"]["student"]["is_active"] is True
    assert rows["Ben"]["school_class"]["name"] == "Grade 4 Red"
    # Largest balance first by default.
    assert [r["student"]["name"] for r in data["rows"]] == ["Ben", "Eve", "Amy", "Dan", "Cal"]
    s = data["summary"]
    # Billed 20000 + 20000; paid 5249.50; term outstanding 14750.50 + 20000; arrears 19750.50 x 2;
    # credit 6000; balance 14750.50 + 39750.50 + 19750.50 - 6000 = 68251.50.
    assert (s["billed"], s["paid"], s["term_outstanding"], s["arrears"], s["later"]) == \
        ("40000.00", "5249.50", "34750.50", "39501.00", "0.00")
    assert (s["outstanding"], s["credit"], s["balance"]) == ("74251.50", "6000.00", "68251.50")
    assert (s["students"], s["owing"], s["with_arrears"], s["in_credit"]) == (5, 3, 2, 1)


@pytest.mark.django_db
def test_looking_back_at_term_1_puts_later_debt_in_later(accounts):
    rows = by_name(get(client_for(accounts.bursar), BALANCES, term=accounts.t1.pk))
    assert tuple(rows["Amy"][f] for f in FIGURES) == \
        ("19750.50", "19750.50", "0.00", "0.00", "14750.50", "0.00", "14750.50")
    assert tuple(rows["Ben"][f] for f in FIGURES) == \
        ("19750.50", "0.00", "19750.50", "0.00", "20000.00", "0.00", "39750.50")
    assert tuple(rows["Cal"][f] for f in FIGURES) == \
        ("24000.00", "24000.00", "0.00", "0.00", "0.00", "6000.00", "-6000.00")


@pytest.mark.django_db
@pytest.mark.parametrize("term_attr", ["t1", "t2", "t_next"])
def test_every_row_reconciles_with_the_students_statement(accounts, term_attr):
    data = get(client_for(accounts.bursar), BALANCES, term=getattr(accounts, term_attr).pk)
    for r in data["rows"]:
        parts = D(r["arrears"]) + D(r["term_outstanding"]) + D(r["later"])
        assert D(r["outstanding"]) == parts
        assert D(r["balance"]) == parts - D(r["credit"])
        student = type(accounts.amy).objects.get(pk=r["student"]["id"])
        assert r["balance"] == statement(student)["totals"]["balance"]
    for f in FIGURES + ("outstanding",):
        assert data["summary"][f] == str(sum((D(r[f]) for r in data["rows"]), D("0.00")))


@pytest.mark.django_db
def test_balances_filters_and_sorts(accounts):
    c = client_for(accounts.bursar)
    t2 = accounts.t2.pk
    names = lambda **p: [r["student"]["name"] for r in get(c, BALANCES, term=t2, **p)["rows"]]  # noqa: E731
    assert names(grade="grade-7") == ["Cal"]
    assert names(school_class=accounts.g4_red.pk) == ["Ben", "Dan"]
    assert names(status="owing") == ["Ben", "Eve", "Amy"]
    assert names(status="arrears") == ["Ben", "Eve"]
    assert names(status="credit") == ["Cal"]
    assert names(status="clear") == ["Dan", "Cal"]
    assert names(q="eve") == ["Eve"]
    assert names(q="S-AMY") == ["Amy"]
    # Words split on U+FEFF and U+0085 as on the screen (lib/reports.ts SEARCH_BLANKS).
    assert names(q="eve\ufeffs-eve") == ["Eve"]
    assert names(q="eve\x85s-eve") == ["Eve"]
    assert names(sort="name") == ["Amy", "Ben", "Cal", "Dan", "Eve"]
    assert names(sort="arrears") == ["Ben", "Eve", "Amy", "Dan", "Cal"]
    assert names(sort="class") == ["Amy", "Eve", "Ben", "Dan", "Cal"]  # grade-4 Blue, grade-4 Red, grade-7
    # Summary follows the filter.
    s = get(c, BALANCES, term=t2, grade="grade-4")["summary"]
    assert (s["students"], s["balance"], s["credit"]) == (4, "74251.50", "0.00")


@pytest.mark.django_db
def test_sorting_by_class_follows_school_order_and_puts_no_class_last(accounts):
    fay = accounts.student("S-FAY", accounts.pp1, first_name="Fay")
    gus = accounts.student("S-GUS", None, first_name="Gus")
    pay(accounts, fay, "100.00", date(2027, 5, 1))
    pay(accounts, gus, "100.00", date(2027, 5, 1))
    rows = get(client_for(accounts.bursar), BALANCES, term=accounts.t2.pk, sort="class")["rows"]
    # "pp1" sorts after "grade-7" alphabetically; PP1 comes first in school order.
    assert [r["student"]["name"] for r in rows] == ["Fay", "Amy", "Eve", "Ben", "Dan", "Cal", "Gus"]
    assert rows[-1]["school_class"] is None


@pytest.mark.django_db
def test_balances_default_to_the_current_term(accounts):
    Term.objects.filter(pk=accounts.t2.pk).update(is_current=True)
    assert get(client_for(accounts.admin), BALANCES)["term"]["id"] == accounts.t2.pk


@pytest.mark.django_db
@pytest.mark.parametrize("params, field", [
    ({"term": "99999"}, "term"), ({"term": "x"}, "term"), ({"grade": "grade-99"}, "grade"),
    ({"school_class": "-1"}, "school_class"), ({"status": "late"}, "status"), ({"sort": "random"}, "sort"),
    ({"q": "x" * 101}, "q"), ({"q": "a\x00b"}, "q"), ({"q": "a\x1bb"}, "q"),
])
def test_bad_balances_input_is_a_400_naming_the_field(accounts, params, field):
    res = client_for(accounts.bursar).get(BALANCES, params)
    assert res.status_code == 400 and field in res.json(), res.content


@pytest.mark.django_db
def test_balances_with_no_terms_is_a_400(db):
    res = client_for(bursar_only()).get(BALANCES)
    assert res.status_code == 400 and "term" in res.json()


@pytest.mark.django_db
def test_balances_query_count_does_not_grow_with_students(accounts):
    c = client_for(accounts.bursar)

    def queries():
        with CaptureQueriesContext(connection) as ctx:
            get(c, BALANCES, term=accounts.t2.pk)
        return len(ctx.captured_queries)

    before = queries()
    for i in range(6):
        u = accounts.student(f"S-X{i}", accounts.g4_blue, first_name=f"X{i}")
        pay(accounts, u, "10.00", date(2027, 5, 1))
    Invoice.objects.generate_for_term(accounts.t2, issued_by=accounts.bursar)
    assert queries() == before


@pytest.mark.django_db
def test_balances_csv(accounts):
    res = client_for(accounts.bursar).get(BALANCES, {"term": accounts.t2.pk, "format": "csv"})
    assert res["Content-Disposition"] == 'attachment; filename="balances-arrears-2027-term-2.csv"'
    rows = read_csv(res)
    header = rows.index(["Admission no.", "Student", "Class", "Status", "Billed Term 2 2027", "Paid",
                         "Term balance", "Arrears", "Later terms", "Credit", "Balance"])
    body = rows[header + 1:]
    assert body[0] == ["S-BEN", "Ben", "Grade 4 Red", "Active", "20000.00", "0.00", "20000.00", "19750.50",
                       "0.00", "0.00", "39750.50"]
    assert ["S-EVE", "Eve", "Grade 4 Blue", "Left", "0.00", "0.00", "0.00", "19750.50", "0.00", "0.00",
            "19750.50"] in body
    assert body[-1] == ["Total", "5 students", "", "", "40000.00", "5249.50", "34750.50", "39501.00", "0.00",
                        "6000.00", "68251.50"]
