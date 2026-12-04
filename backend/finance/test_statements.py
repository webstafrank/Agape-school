"""Statements, a student's own receipts, and /api/school/fees/ served from finance.

The main scenario (hand-computed, see `account`):

  Amy, Grade 4.
    Term 1 2027 invoice: Tuition 18,500.00 + Activity 1,250.50 = 19,750.50, then an
      adjustment "Sibling discount" of 750.50, so the invoice total is 19,000.00.
    Term 2 2027 invoice: Tuition 20,000.00.                     Billed: 39,000.00
  Payments (all before the invoices were issued, so they start as credit):
    P1 2026-11-01 cash   10,000.00
    P2 2026-11-15 M-Pesa 12,000.00
    P3 2026-11-20 bank    5,000.00  VOIDED
    P4 2026-12-01 cash    1,000.00                             Paid:   23,000.00
  Oldest debt first:
    P1 10,000 -> Term 1 (owes 9,000 after)
    P2 12,000 -> Term 1 9,000 (settled) + Term 2 3,000
    P4  1,000 -> Term 2 (owes 16,000 after)
  Term 1: billed 19,000.00 paid 19,000.00 balance 0.00
  Term 2: billed 20,000.00 paid  4,000.00 balance 16,000.00       Balance: 16,000.00
"""
import json
from datetime import date
from decimal import Decimal as D

import pytest
from django.utils import timezone

from .conftest import client_for
from .models import Invoice, InvoiceLine, Payment

ME_STATEMENT = "/api/finance/me/statement/"
ME_RECEIPTS = "/api/finance/me/receipts/"
FEES = "/api/school/fees/"


def statement_url(student):
    return f"/api/finance/students/{student.pk}/statement/"


def pay(school, student, amount, on, method="cash", reference=""):
    return Payment.objects.create(student=student, amount=D(amount), method=method, reference=reference,
                                  paid_on=on, received_by=school.bursar, note="internal: called the parent")


@pytest.fixture
def account(school):
    s = school
    s.p1 = pay(s, s.amy, "10000.00", date(2026, 11, 1))
    s.p2 = pay(s, s.amy, "12000.00", date(2026, 11, 15), "mpesa", "QGH7XK2L9P")
    s.p3 = pay(s, s.amy, "5000.00", date(2026, 11, 20), "bank", "FT24123ABC")
    s.p3.void(by=s.bursar, reason="Bank slip belonged to another family")
    s.p4 = pay(s, s.amy, "1000.00", date(2026, 12, 1))
    Invoice.objects.generate_for_term(s.t1, issued_by=s.bursar)
    s.inv1 = Invoice.objects.get(student=s.amy, term=s.t1)
    s.inv1.add_line(kind=InvoiceLine.Kind.DISCOUNT, amount=D("750.50"), description="Sibling discount",
                    created_by=s.bursar)
    s.fee(s.t2, "grade-4", s.tuition, "20000.00")
    Invoice.objects.generate_for_term(s.t2, issued_by=s.bursar)
    s.inv2 = Invoice.objects.get(student=s.amy, term=s.t2)
    # Ben has his own money on the books, which Amy must never see.
    s.ben_inv = Invoice.objects.get(student=s.ben, term=s.t1)
    s.ben_pay = pay(s, s.ben, "300.00", date(2026, 11, 2))
    return s


# ---------------------------------------------------------------- the statement


def test_statement_answers_the_parents_questions(account):
    s = account
    body = client_for(s.bursar).get(statement_url(s.amy)).json()
    assert body["student"] == {"id": s.amy.pk, "name": "Amy", "username": "S-AMY", "class": {
        "id": s.g4_blue.pk, "name": "Grade 4 Blue", "grade": "grade-4", "grade_label": "Grade 4", "year": 2027}}
    assert body["totals"] == {"billed": "39000.00", "paid": "23000.00", "balance": "16000.00", "credit": "0.00"}

    t1, t2 = body["terms"]
    assert (t1["term"]["label"], t1["billed"], t1["paid"], t1["balance"]) == ("Term 1 2027", "19000.00", "19000.00", "0.00")
    assert (t2["term"]["label"], t2["billed"], t2["paid"], t2["balance"]) == ("Term 2 2027", "20000.00", "4000.00", "16000.00")

    inv1 = t1["invoices"][0]
    assert (inv1["charges"], inv1["discounts"], inv1["total"], inv1["outstanding"]) == \
        ("19750.50", "750.50", "19000.00", "0.00")
    assert [(l["description"], l["kind"], l["amount"], l["adjustment"]) for l in inv1["lines"]] == [
        ("Tuition", "charge", "18500.00", False), ("Activity", "charge", "1250.50", False),
        ("Sibling discount", "discount", "750.50", True)]
    # What each payment paid off.
    assert [(p["receipt_number"], p["amount"]) for p in inv1["paid_by"]] == [
        (s.p1.receipt_number, "10000.00"), (s.p2.receipt_number, "9000.00")]
    assert [(p["receipt_number"], p["amount"]) for p in t2["invoices"][0]["paid_by"]] == [
        (s.p2.receipt_number, "3000.00"), (s.p4.receipt_number, "1000.00")]

    payments = {p["receipt_number"]: p for p in body["payments"]}
    assert [(a["invoice_number"], a["amount"]) for a in payments[s.p2.receipt_number]["applied"]] == [
        (s.inv1.number, "9000.00"), (s.inv2.number, "3000.00")]
    voided = payments[s.p3.receipt_number]
    assert voided["voided"] and voided["applied"] == [] and voided["void_reason"].startswith("Bank slip")
    assert "note" not in payments[s.p1.receipt_number]  # internal notes stay off statements


def test_ledger_runs_in_date_order_and_reconciles_line_by_line(account):
    s = account
    ledger = client_for(s.bursar).get(statement_url(s.amy)).json()["ledger"]
    today = str(timezone.localdate())
    assert [(e["date"], e["kind"], e["reference"], e["debit"], e["credit"], e["balance"], e["voided"])
            for e in ledger] == [
        ("2026-11-01", "payment", s.p1.receipt_number, "0.00", "10000.00", "-10000.00", False),
        ("2026-11-15", "payment", s.p2.receipt_number, "0.00", "12000.00", "-22000.00", False),
        ("2026-11-20", "payment", s.p3.receipt_number, "0.00", "5000.00", "-22000.00", True),
        ("2026-12-01", "payment", s.p4.receipt_number, "0.00", "1000.00", "-23000.00", False),
        (today, "invoice", s.inv1.number, "19750.50", "0.00", "-3249.50", False),
        (today, "invoice", s.inv2.number, "20000.00", "0.00", "16750.50", False),
        (today, "adjustment", s.inv1.number, "0.00", "750.50", "16000.00", False),
    ]
    # Line by line: each balance is the previous one plus this entry (void entries move nothing).
    running = D("0")
    for e in ledger:
        if not e["voided"]:
            running += D(e["debit"]) - D(e["credit"])
        assert D(e["balance"]) == running
    assert ledger[-1]["balance"] == "16000.00"


def test_voiding_an_invoice_reflows_every_figure_with_nothing_to_repair(account):
    s = account
    s.inv1.void(by=s.bursar, reason="Issued to the wrong grade")
    body = client_for(s.bursar).get(statement_url(s.amy)).json()
    # 23,000 received, only Term 2 (20,000) is billed: paid in full, 3,000 credit.
    assert body["totals"] == {"billed": "20000.00", "paid": "23000.00", "balance": "-3000.00", "credit": "3000.00"}
    t1, t2 = body["terms"]
    assert (t1["billed"], t1["paid"], t1["balance"]) == ("0.00", "0.00", "0.00")
    assert t1["invoices"][0]["voided"] and t1["invoices"][0]["void_reason"] == "Issued to the wrong grade"
    assert (t2["billed"], t2["paid"], t2["balance"]) == ("20000.00", "20000.00", "0.00")
    ledger = body["ledger"]
    assert [e["voided"] for e in ledger if e["reference"] == s.inv1.number] == [True, True]
    assert ledger[-1]["balance"] == "-3000.00"


def test_bursar_admin_and_the_student_see_the_same_statement(account):
    s = account
    bursar = client_for(s.bursar).get(statement_url(s.amy))
    admin = client_for(s.admin).get(statement_url(s.amy))
    mine = client_for(s.amy).get(ME_STATEMENT)
    assert bursar.status_code == admin.status_code == mine.status_code == 200
    assert bursar.json() == admin.json()
    # The student's copy is the same statement with every void reason blanked (see below).
    staff_view = json.loads(json.dumps(bursar.json()).replace(
        json.dumps("Bank slip belonged to another family"), json.dumps("")))
    assert mine.json() == staff_view


def test_void_reasons_never_reach_a_student(account):
    """A bursar's reason can name another child. Students see "void", nothing more."""
    s = account
    secret = "wrong child: belongs to Ben"
    extra = pay(s, s.amy, "250.00", date(2026, 11, 25), "mpesa", "QGH7XK2L9Z")
    extra.void(by=s.bursar, reason=secret)
    s.inv2.void(by=s.bursar, reason=secret + " (invoice)")
    # The bursar still sees the reasons...
    assert secret in client_for(s.bursar).get(statement_url(s.amy)).content.decode()
    # ...no student-facing response carries them, or who voided.
    c = client_for(s.amy)
    responses = [c.get(ME_STATEMENT), c.get(ME_RECEIPTS), c.get(f"{ME_RECEIPTS}{s.p1.pk}/"), c.get(FEES),
                 c.get(f"{FEES}{s.inv1.pk}/")]
    for res in responses:
        assert res.status_code == 200
        text = res.content.decode()
        assert "wrong child" not in text and "Bank slip" not in text and "Bea Bursar" not in text.replace(
            '"received_by_name":"Bea Bursar"', ""), res.request["PATH_INFO"]
    body = c.get(ME_STATEMENT).json()
    voided = [p for p in body["payments"] if p["voided"]]
    assert voided and all(p["void_reason"] == "" for p in voided)
    assert all(e["void_reason"] == "" for e in body["ledger"])
    assert any(e["voided"] for e in body["ledger"])


def test_statement_for_a_student_with_nothing_on_the_books(school):
    body = client_for(school.bursar).get(statement_url(school.cal)).json()
    assert body["terms"] == [] and body["ledger"] == [] and body["payments"] == []
    assert body["totals"] == {"billed": "0.00", "paid": "0.00", "balance": "0.00", "credit": "0.00"}


def test_statement_of_a_student_who_left_is_still_readable(account):
    account.amy.is_active = False
    account.amy.save()
    assert client_for(account.bursar).get(statement_url(account.amy)).json()["totals"]["balance"] == "16000.00"


@pytest.mark.parametrize("who", ["teacher", "admin_id", "missing"])
def test_statement_of_a_non_student_is_404(account, who):
    pk = {"teacher": account.teacher.pk, "admin_id": account.admin.pk, "missing": 999999}[who]
    assert client_for(account.bursar).get(f"/api/finance/students/{pk}/statement/").status_code == 404


def test_statement_costs_a_fixed_number_of_queries(account, django_assert_max_num_queries):
    for i in range(10):
        pay(account, account.amy, "10.00", date(2026, 11, 3))
    with django_assert_max_num_queries(5):
        client_for(account.bursar).get(statement_url(account.amy))


# ---------------------------------------------------------------- a student's own receipts


def test_student_lists_only_their_own_non_void_receipts(account):
    s = account
    res = client_for(s.amy).get(ME_RECEIPTS)
    assert res.status_code == 200
    got = [r["receipt_number"] for r in res.json()]
    assert sorted(got) == sorted([s.p1.receipt_number, s.p2.receipt_number, s.p4.receipt_number])
    one = client_for(s.amy).get(f"{ME_RECEIPTS}{s.p2.pk}/").json()
    assert set(one) == {"id", "receipt_number", "student", "amount", "method", "method_label", "reference",
                        "paid_on", "transaction_total", "received_by_name", "created_at", "allocation"}
    assert [(a["invoice_number"], a["amount"]) for a in one["allocation"]["applied"]] == [
        (s.inv1.number, "9000.00"), (s.inv2.number, "3000.00")]


def student_leaks(account):
    """Every way Amy could see Ben's money (or her own void receipt). Empty means none.

    Shared by the real test and the mutation tests below, which remove a filter on purpose
    and prove this detector then reports the leak.
    """
    s, c, leaks = account, client_for(account.amy), []
    for url in (f"{ME_RECEIPTS}{s.ben_pay.pk}/", f"{ME_RECEIPTS}{s.p3.pk}/", f"{FEES}{s.ben_inv.pk}/"):
        if (code := c.get(url).status_code) != 404:
            leaks.append(f"GET {url} -> {code}")
    if {r["id"] for r in c.get(ME_RECEIPTS).json()} & {s.ben_pay.pk, s.p3.pk}:
        leaks.append("receipt list shows another student's or a void receipt")
    if {r["student"] for r in c.get(FEES).json()} != {s.amy.pk}:
        leaks.append("fees list shows another student's rows")
    if c.get(ME_STATEMENT).json()["student"]["id"] != s.amy.pk:
        leaks.append("statement is not Amy's")
    return leaks


def test_a_student_can_never_read_another_students_receipt_or_fees(account):
    assert student_leaks(account) == []


def test_mutation_without_the_receipt_owner_filter_the_test_fails(account, monkeypatch):
    from . import views

    monkeypatch.setattr(views.MyReceiptViewSet, "get_queryset",
                        lambda self: Payment.objects.select_related("student", "received_by"))
    assert any("me/receipts" in leak or "receipt list" in leak for leak in student_leaks(account))


def test_mutation_without_the_fees_owner_filter_the_test_fails(account, monkeypatch):
    from . import views

    monkeypatch.setattr(views, "role_of", lambda user: None)  # the student filter never applies
    leaks = student_leaks(account)
    assert any("fees" in leak for leak in leaks), leaks


@pytest.mark.parametrize("junk", ["abc", "1.5", "%C2%B2"])
def test_junk_ids_are_404_not_500(account, junk):
    c = client_for(account.amy)
    assert c.get(f"{ME_RECEIPTS}{junk}/").status_code == 404
    assert c.get(f"{FEES}{junk}/").status_code == 404


# ---------------------------------------------------------------- /api/school/fees/


def test_fees_page_shows_per_term_figures_from_the_allocation(account):
    s = account
    rows = client_for(s.amy).get(FEES).json()
    assert [(r["term_label"], r["amount_due"], r["amount_paid"], r["balance"]) for r in rows] == [
        ("Term 2 2027", "20000.00", "4000.00", "16000.00"),
        ("Term 1 2027", "19000.00", "19000.00", "0.00"),
    ]
    assert set(rows[0]) == {"id", "student", "term", "term_label", "amount_due", "amount_paid", "balance", "updated_at"}
    assert rows[0]["id"] == s.inv2.pk and rows[0]["student"] == s.amy.pk and rows[0]["term"] == s.t2.pk
    one = client_for(s.amy).get(f"{FEES}{s.inv1.pk}/").json()
    assert one == rows[1]


def test_fees_page_shows_credit_as_a_negative_balance_on_the_latest_term(account):
    s = account
    pay(s, s.amy, "16500.00", date(2026, 12, 2))  # 500 more than owed
    rows = client_for(s.amy).get(FEES).json()
    assert [(r["amount_paid"], r["balance"]) for r in rows] == [("20500.00", "-500.00"), ("19000.00", "0.00")]
    assert sum(D(r["balance"]) for r in rows) == D("-500.00")


def test_fees_page_hides_void_invoices_and_updates_when_money_moves(account):
    s = account
    before = client_for(s.amy).get(f"{FEES}{s.inv2.pk}/").json()
    s.p4.void(by=s.bursar, reason="Bounced")
    after = client_for(s.amy).get(f"{FEES}{s.inv2.pk}/").json()
    assert (after["amount_paid"], after["balance"]) == ("3000.00", "17000.00")
    assert after["updated_at"] > before["updated_at"]
    s.inv2.void(by=s.bursar, reason="Wrong term")
    assert [r["term_label"] for r in client_for(s.amy).get(FEES).json()] == ["Term 1 2027"]
    assert client_for(s.amy).get(f"{FEES}{s.inv2.pk}/").status_code == 404


def test_admin_reads_every_students_fees_staff_and_bursar_do_not(account, django_assert_max_num_queries):
    s = account
    with django_assert_max_num_queries(5):
        rows = client_for(s.admin).get(FEES).json()
    assert {r["student"] for r in rows} == {s.amy.pk, s.ben.pk, s.cal.pk}
    assert client_for(s.admin).get(f"{FEES}{s.ben_inv.pk}/").json()["amount_paid"] == "300.00"
    assert client_for(s.admin).post(FEES, {}, format="json").status_code == 405
    for who in (s.teacher, s.bursar):
        assert client_for(who).get(FEES).status_code == 403
        assert client_for(who).get(f"{FEES}{s.inv1.pk}/").status_code == 403
