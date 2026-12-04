"""Which payment paid off which invoice: one pure function, no database, no Django.

Owner decision (2026-12-03): OLDEST DEBT FIRST, derived, never stored.

  - Non-void payments, in (paid_on, id) order, pay non-void invoices in (term start date,
    issued_at, id) order. Arrears are always cleared before the current term.
  - Money left over after every invoice is paid is CREDIT on the student's account. Credit
    is not a stored row: the next time this runs with a newly issued invoice in the list,
    the leftover money simply pays it.
  - Voided invoices and voided payments take no part. Voiding anything just changes the
    input, so every figure is recomputed with nothing stored to repair.
  - One exception, for the FeeRecord migration only: an opening-balance payment carries
    `applies_to`, the migrated invoice it was recorded against before finance existed. It
    pays that invoice first (if the invoice is still open), and only what is left over joins
    the oldest-debt-first pass. That keeps each migrated term's paid figure identical to the
    FeeRecord it came from. Ordinary payments never have `applies_to`.

Every view that shows paid, outstanding, balance or credit calls `allocate` (through
finance/ledger.py), so the bursar, the admin and the student always see the same numbers.

Decimal throughout; floats are refused, because 0.1 + 0.2 is not money.
"""
from dataclasses import dataclass, field
from decimal import Decimal

ZERO = Decimal("0.00")


@dataclass(frozen=True)
class Bill:
    """An invoice as the allocation sees it. `order` sorts oldest first."""

    id: int
    total: Decimal
    order: tuple
    voided: bool = False


@dataclass(frozen=True)
class Money:
    """A payment as the allocation sees it. `order` sorts earliest first."""

    id: int
    amount: Decimal
    order: tuple
    voided: bool = False
    applies_to: int | None = None


@dataclass
class BillResult:
    total: Decimal
    paid: Decimal = ZERO
    outstanding: Decimal = ZERO
    voided: bool = False
    # (payment id, amount) in the order the money was applied.
    paid_by: list = field(default_factory=list)


@dataclass
class MoneyResult:
    amount: Decimal
    # (invoice id, amount) in the order the money was applied.
    applied: list = field(default_factory=list)
    credit: Decimal = ZERO
    voided: bool = False


@dataclass
class Allocation:
    invoices: dict
    payments: dict
    billed: Decimal  # sum of non-void invoice totals
    paid: Decimal  # sum of non-void payments
    credit: Decimal  # money received that no open invoice needs (yet)

    @property
    def balance(self) -> Decimal:
        """What the student owes now. Negative means the school holds credit for them."""
        return self.billed - self.paid

    @property
    def outstanding(self) -> Decimal:
        return sum((r.outstanding for r in self.invoices.values()), ZERO)


def _decimal(value, what) -> Decimal:
    if not isinstance(value, Decimal):
        raise TypeError(f"{what} must be a Decimal, got {type(value).__name__}")
    if not value.is_finite():
        raise ValueError(f"{what} must be a finite amount")
    return value


def allocate(bills, payments) -> Allocation:
    """Apply `payments` to `bills`, oldest debt first. See the module docstring for the rules."""
    bills, payments = list(bills), list(payments)
    if len({b.id for b in bills}) != len(bills):
        raise ValueError("duplicate invoice id")
    if len({p.id for p in payments}) != len(payments):
        raise ValueError("duplicate payment id")
    for b in bills:
        if _decimal(b.total, f"invoice {b.id} total") < ZERO:
            raise ValueError(f"invoice {b.id} total is negative")
    for p in payments:
        if _decimal(p.amount, f"payment {p.id} amount") <= ZERO:
            raise ValueError(f"payment {p.id} amount must be positive")

    open_bills = sorted((b for b in bills if not b.voided), key=lambda b: b.order)
    open_payments = sorted((p for p in payments if not p.voided), key=lambda p: p.order)

    invoices = {b.id: BillResult(total=b.total, voided=b.voided) for b in bills}
    results = {p.id: MoneyResult(amount=p.amount, voided=p.voided) for p in payments}
    owed = {b.id: b.total for b in open_bills}
    left = {p.id: p.amount for p in open_payments}

    def apply(payment_id, bill_id):
        take = min(left[payment_id], owed[bill_id])
        if take > ZERO:
            left[payment_id] -= take
            owed[bill_id] -= take
            invoices[bill_id].paid_by.append((payment_id, take))
            results[payment_id].applied.append((bill_id, take))

    # Pass 1: migrated opening balances pay the invoice they were recorded against.
    for p in open_payments:
        if p.applies_to is not None and p.applies_to in owed:
            apply(p.id, p.applies_to)

    # Pass 2: everything left, oldest debt first. `i` skips invoices already paid in full.
    i = 0
    for p in open_payments:
        while left[p.id] > ZERO and i < len(open_bills):
            if owed[open_bills[i].id] == ZERO:
                i += 1
                continue
            apply(p.id, open_bills[i].id)

    for b in open_bills:
        r = invoices[b.id]
        r.outstanding = owed[b.id]
        r.paid = b.total - owed[b.id]
    for p in open_payments:
        results[p.id].credit = left[p.id]

    return Allocation(
        invoices=invoices,
        payments=results,
        billed=sum((b.total for b in open_bills), ZERO),
        paid=sum((p.amount for p in open_payments), ZERO),
        credit=sum(left.values(), ZERO),
    )
