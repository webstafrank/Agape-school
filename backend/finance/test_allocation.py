"""finance.allocation.allocate: table tests with hand-computed numbers, then invariants.

No database. Every expected figure below was worked out by hand from the rules in the
module docstring (oldest debt first, leftover is credit, voided rows take no part,
migrated opening balances pay their own invoice first).
"""
import random
from datetime import date
from decimal import Decimal as D

import pytest

from .allocation import ZERO, Bill, Money, allocate

T1, T2, T3 = date(2027, 1, 5), date(2027, 5, 3), date(2027, 9, 1)


def bill(id, total, term_start=T1, voided=False):
    return Bill(id=id, total=D(total), order=(term_start, id), voided=voided)


def pay(id, amount, on=date(2027, 2, 1), voided=False, applies_to=None):
    return Money(id=id, amount=D(amount), order=(on, id), voided=voided, applies_to=applies_to)


def paid(a):
    return {i: str(r.paid) for i, r in a.invoices.items()}


def owed(a):
    return {i: str(r.outstanding) for i, r in a.invoices.items()}


def test_exact_pay_off():
    a = allocate([bill(1, "19750.50")], [pay(10, "19750.50")])
    assert paid(a) == {1: "19750.50"} and owed(a) == {1: "0.00"}
    assert a.credit == ZERO and a.balance == ZERO
    assert a.payments[10].applied == [(1, D("19750.50"))]


def test_partial_payment_leaves_the_rest_outstanding():
    a = allocate([bill(1, "19750.50")], [pay(10, "5000.00"), pay(11, "2500.25")])
    assert paid(a) == {1: "7500.25"} and owed(a) == {1: "12250.25"}
    assert a.balance == D("12250.25") and a.credit == ZERO


def test_overpayment_becomes_credit_which_pays_the_next_invoice_issued():
    before = allocate([bill(1, "10000.00")], [pay(10, "12000.00")])
    assert owed(before) == {1: "0.00"}
    assert before.credit == D("2000.00") and before.balance == D("-2000.00")
    assert before.payments[10].credit == D("2000.00")
    # Next term's invoice is issued: nothing else changes, the credit just pays it.
    after = allocate([bill(1, "10000.00"), bill(2, "9000.00", T2)], [pay(10, "12000.00")])
    assert paid(after) == {1: "10000.00", 2: "2000.00"}
    assert owed(after) == {1: "0.00", 2: "7000.00"}
    assert after.credit == ZERO and after.balance == D("7000.00")
    assert after.payments[10].applied == [(1, D("10000.00")), (2, D("2000.00"))]


def test_arrears_are_paid_before_the_current_term_whatever_order_they_were_issued():
    # Term 2 was invoiced first (id 1); Term 1's invoice (id 2) was issued later but is older debt.
    a = allocate([bill(1, "8000.00", T2), bill(2, "5000.00", T1)], [pay(10, "6000.00", on=date(2027, 5, 10))])
    assert paid(a) == {1: "1000.00", 2: "5000.00"}
    assert owed(a) == {1: "7000.00", 2: "0.00"}


def test_voided_payment_takes_no_part_and_everything_recomputes():
    a = allocate([bill(1, "5000.00"), bill(2, "5000.00", T2)],
                 [pay(10, "5000.00"), pay(11, "3000.00", voided=True), pay(12, "1000.00", on=date(2027, 6, 1))])
    assert paid(a) == {1: "5000.00", 2: "1000.00"}
    assert a.payments[11].applied == [] and a.payments[11].credit == ZERO and a.payments[11].voided
    assert a.paid == D("6000.00") and a.balance == D("4000.00")


def test_voided_invoice_releases_its_money_to_the_next_debt():
    # Term 1's invoice is voided (re-issued as id 3); the 4,000 that paid it now pays id 3.
    a = allocate([bill(1, "5000.00", voided=True), bill(2, "6000.00", T2), bill(3, "4500.00", T1)],
                 [pay(10, "4000.00")])
    assert paid(a) == {1: "0.00", 2: "0.00", 3: "4000.00"}
    assert owed(a) == {1: "0.00", 2: "6000.00", 3: "500.00"}
    assert a.invoices[1].voided and a.billed == D("10500.00")


def test_discount_lines_are_already_in_the_invoice_total():
    # 18,500 tuition + 1,250.50 activity - 2,000 sibling discount = 17,750.50.
    total = D("18500.00") + D("1250.50") - D("2000.00")
    a = allocate([Bill(1, total, (T1, 1))], [pay(10, "17750.50")])
    assert owed(a) == {1: "0.00"} and a.credit == ZERO


def test_many_payments_across_three_terms():
    bills = [bill(1, "12000.00", T1), bill(2, "12500.00", T2), bill(3, "13000.00", T3)]
    pays = [pay(10, "7000.00", on=date(2027, 1, 10)), pay(11, "7000.00", on=date(2027, 3, 1)),
            pay(12, "7000.00", on=date(2027, 5, 5)), pay(13, "4000.00", on=date(2027, 9, 2))]
    a = allocate(bills, pays)
    # 25,000 received: T1 12,000 in full, T2 12,500 in full, T3 gets the last 500.
    assert paid(a) == {1: "12000.00", 2: "12500.00", 3: "500.00"}
    assert a.payments[10].applied == [(1, D("7000.00"))]
    assert a.payments[11].applied == [(1, D("5000.00")), (2, D("2000.00"))]
    assert a.payments[12].applied == [(2, D("7000.00"))]
    assert a.payments[13].applied == [(2, D("3500.00")), (3, D("500.00"))]
    assert a.balance == D("12500.00")


def test_payments_apply_in_paid_on_order_not_entry_order():
    # Payment 11 was entered first but received later: 10 (received 1 Jan) pays first.
    a = allocate([bill(1, "100.00"), bill(2, "100.00", T2)],
                 [pay(11, "100.00", on=date(2027, 2, 1)), pay(10, "150.00", on=date(2027, 1, 1))])
    assert a.payments[10].applied == [(1, D("100.00")), (2, D("50.00"))]
    assert a.payments[11].applied == [(2, D("50.00"))] and a.payments[11].credit == D("50.00")


def test_zero_total_invoice_is_never_owed_and_takes_nothing():
    a = allocate([bill(1, "0.00"), bill(2, "300.00", T2)], [pay(10, "100.00")])
    assert paid(a) == {1: "0.00", 2: "100.00"} and owed(a) == {1: "0.00", 2: "200.00"}
    assert a.payments[10].applied == [(2, D("100.00"))]


def test_payment_with_no_invoice_at_all_is_all_credit():
    a = allocate([], [pay(10, "2500.00")])
    assert a.credit == D("2500.00") and a.balance == D("-2500.00") and a.payments[10].applied == []


def test_opening_balance_pays_its_own_invoice_first_so_migrated_terms_keep_their_figures():
    # FeeRecords: T1 due 100 paid 0; T2 due 100 paid 100. Oldest-first alone would move T2's
    # money onto T1. The earmark keeps T1 100 owed and T2 paid in full, as before.
    a = allocate([bill(1, "100.00", T1), bill(2, "100.00", T2)], [pay(10, "100.00", applies_to=2)])
    assert paid(a) == {1: "0.00", 2: "100.00"}


def test_opening_balance_overpayment_flows_on_oldest_debt_first():
    # T1 due 100 paid 120 (FeeRecord balance -20); T2 due 100 paid 80 (balance 20).
    # The 20 extra from T1 pays T2's 20: both terms are settled, overall balance 0 as before.
    a = allocate([bill(1, "100.00", T1), bill(2, "100.00", T2)],
                 [pay(10, "120.00", applies_to=1), pay(11, "80.00", applies_to=2)])
    assert paid(a) == {1: "100.00", 2: "100.00"} and a.credit == ZERO and a.balance == ZERO
    assert a.payments[10].applied == [(1, D("100.00")), (2, D("20.00"))]


def test_opening_balance_against_a_voided_invoice_joins_the_general_pass():
    a = allocate([bill(1, "100.00", voided=True), bill(2, "70.00", T2)], [pay(10, "100.00", applies_to=1)])
    assert paid(a) == {1: "0.00", 2: "70.00"} and a.credit == D("30.00")


@pytest.mark.parametrize("bad", [
    lambda: allocate([Bill(1, 100.0, (T1, 1))], []),
    lambda: allocate([], [Money(1, 5, (T1, 1))]),
])
def test_non_decimal_money_is_refused(bad):
    with pytest.raises(TypeError):
        bad()


@pytest.mark.parametrize("bills, pays", [
    ([bill(1, "-1.00")], []),
    ([], [pay(1, "0.00")]),
    ([], [pay(1, "-5.00")]),
    ([bill(1, "1.00"), bill(1, "2.00")], []),
    ([], [pay(1, "1.00"), pay(1, "2.00")]),
    ([Bill(1, D("NaN"), (T1, 1))], []),
])
def test_impossible_inputs_are_refused(bills, pays):
    with pytest.raises(ValueError):
        allocate(bills, pays)


def test_invariants_hold_on_random_accounts():
    """Seeded, so it is deterministic: 500 random accounts, every invariant checked."""
    rng = random.Random(20261204)
    starts = [date(2026, 1, 5), date(2026, 5, 4), date(2026, 9, 1), T1, T2, T3]
    for _ in range(500):
        bills = [Bill(i, D(rng.randint(0, 3_000_000)) / 100, (rng.choice(starts), i), rng.random() < 0.15)
                 for i in range(rng.randint(0, 6))]
        pays = [Money(100 + j, D(rng.randint(1, 2_500_000)) / 100, (date(2027, 1, 1 + rng.randint(0, 27)), 100 + j),
                      rng.random() < 0.15,
                      rng.choice([None, None, *(b.id for b in bills)]) if bills else None)
                for j in range(rng.randint(0, 6))]
        a = allocate(bills, pays)
        for p in pays:
            r = a.payments[p.id]
            assert sum((x for _, x in r.applied), ZERO) + r.credit == (ZERO if p.voided else p.amount)
            assert r.credit >= ZERO
        for b in bills:
            r = a.invoices[b.id]
            assert r.paid + r.outstanding == (ZERO if b.voided else b.total)
            assert r.paid == sum((x for _, x in r.paid_by), ZERO)
            assert ZERO <= r.outstanding
        # Every shilling received is either on an invoice or held as credit.
        assert sum((r.paid for r in a.invoices.values()), ZERO) + a.credit == a.paid
        # Credit only exists when nothing is owed.
        assert a.credit == ZERO or a.outstanding == ZERO
        assert a.balance == a.outstanding - a.credit
        # Oldest debt first: once a later invoice has general (non-earmarked) money, every
        # older open invoice is paid in full.
        open_bills = sorted((b for b in bills if not b.voided), key=lambda b: b.order)
        earmarked = {p.applies_to for p in pays if not p.voided and p.applies_to is not None}
        for k, b in enumerate(open_bills):
            general = [x for pid, x in a.invoices[b.id].paid_by
                       if not any(p.id == pid and p.applies_to == b.id for p in pays)]
            if general and b.id not in earmarked:
                assert all(a.invoices[o.id].outstanding == ZERO for o in open_bills[:k])
