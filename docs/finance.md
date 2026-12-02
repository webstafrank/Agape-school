# Finance module: school fees + expenditure

Status: approved design (2026-12-02). Build order is Phase 5 of `PLAN.md`, ahead of deploy (Phase 6).

## Why

Before this, fees were one `FeeRecord` per student per term (`backend/school/models.py`) with a
hand-edited `amount_paid`. That gives a balance and nothing else: no per-payment history, no
receipts, no audit trail, no fee structure, no expenditure tracking.

Outcome this design commits to: every shilling in or out has one immutable row recording who,
when and how; a student's balance is derived from those rows and never typed in; the bursar can
produce collected-vs-expected, defaulters, and income-vs-expenditure for a term without a
spreadsheet.

## Owner decisions

- New `bursar` role runs finance. Admin gets read-only finance reports. Staff get nothing.
- Payments are entered by hand (cash / bank / M-Pesa code / cheque); the system issues numbered
  receipts. M-Pesa Paybill auto-import (Daraja C2B) comes later.
- v1 scope: fee structures + invoices, payments + receipts, expenditure, reports + dashboard.
- No parent role yet. Students keep seeing their own fee status, plus their own receipts.

Added 2026-12-02, at the start of Phase 5 item 2:

- **Fees are set per grade per term**, not per class: every stream of a grade pays the same.
  Invoices look up the grade of the student's class.
- **Optional items are a per-student opt-in** (lunch, transport, clubs). The opt-in stays in
  place term to term until the bursar removes it; invoice generation bills it automatically,
  priced from that grade's fee table.
- **A grade's fee table locks once that term is invoiced.** After any non-void invoice exists for
  (term, grade), its fee rows can't be created, changed or deleted by any route, so every invoice
  matches what parents were told. Corrections are adjustment lines on individual invoices.
  Voiding every invoice for that (term, grade) unlocks it.

## Architecture

New Django app `backend/finance/` (own models, serializers, views, urls, tests). It reads `User`,
`Term`, `SchoolClass` from `accounts`/`school`, but nothing in `school` imports `finance`. Same
deploy unit as the rest of the backend; a separate service would be overkill at this size.

Frontend: `frontend/src/app/portal/bursar/*`, components in `frontend/src/components/` (one per
file, named exports), all calls in a finance section of `frontend/src/lib/api.ts`, copy in
`frontend/src/content/finance.ts`.

## Accounting rules

1. **Nothing is deleted or edited after posting.** Invoices, payments and expenses are void-only
   (`voided_at`, `voided_by`, `void_reason` required). Corrections are void + re-enter, or an
   adjustment line. Django admin registers them read-only.
2. **Balance is derived, never stored:** `sum(invoice lines) - sum(non-void payments)` per
   student, computed with DB aggregation. Arrears carry across terms (one student account, not a
   per-term silo); the per-term view shows billed this term, paid this term, and carried-forward
   balance.
3. **Money is `Decimal`:** `DecimalField(12, 2)`, positive amounts with `MinValueValidator`.
   Discounts and bursaries are explicit discount-kind invoice lines, never negative payments.
4. **Receipt, invoice and voucher numbers are gapless per year** (`RCT-2027-00042`), allocated
   from a `DocumentSequence` row under `select_for_update()` inside the same transaction as the
   insert.
5. **Duplicate guard:** M-Pesa and bank references are unique among non-void payments (partial
   unique constraint), so the same code cannot be entered twice.
6. **Invoice generation is idempotent:** "generate invoices for term T" creates missing invoices
   only; re-running changes nothing. Students added mid-term get theirs on the next run.

## Models (`backend/finance/models.py`)

| Model | Fields |
|---|---|
| `FeeItem` | name (Tuition, Lunch, Transport, Activity...), `is_optional`, `is_active` |
| `FeeStructure` | term, grade, fee_item, amount; unique (term, grade, item); locked once (term, grade) is invoiced; "copy from previous term" action |
| `StudentFeeOption` | student, optional fee_item; unique (student, item); persists term to term |
| `Invoice` | number, student, term, class + grade at issue, issued_at, issued_by, void fields; one non-void invoice per (student, term) |
| `InvoiceLine` | invoice, fee_item (nullable), description, kind (`charge` / `discount`), amount; append-only (adjustments are new lines) |
| `Payment` | receipt_number, student, amount, method, reference, paid_on, received_by, note, void fields |
| `ExpenseCategory` | name (Salaries, Food, Maintenance, Utilities, Transport, Supplies...) |
| `Expense` | voucher_number, category, amount, paid_on, payee, method, reference, description, receipt_url (cloud storage URL, same pattern as `gallery.MediaItem.url`), recorded_by, void fields |
| `DocumentSequence` | prefix, year, last_value |

## Permissions (enforced on the backend)

- `BURSAR = "bursar"` added to `User.Role` (`backend/accounts/models.py`) and to
  `backend/school/permissions.py`; views reuse `RoleIn` + `allowed_roles`.
- bursar: full finance API. admin: read-only (safe methods) on finance data. student: own statement and
  own receipts only (queryset filtered by `request.user`, so another student's ID returns 404).
  staff: 403 everywhere in finance. bursar: 403 on results, users and gallery-admin endpoints.
- Every finance endpoint gets an object-level test (student A cannot read B's invoice or receipt
  by ID). No finance data on any public endpoint; the defaulters list exists only in the bursar
  portal.

## API (`/api/finance/...`)

`fee-items`, `fee-structures` (+ `copy-from`), `invoices` (+ `generate?term=`), `payments`
(+ `void`), `expenses` (+ `void`), `expense-categories`, `students/<id>/statement`,
`me/statement`, `me/receipts/<id>`, and reports `term-summary`, `defaulters`,
`expenses-by-category`, `income-vs-expenditure` (by month), each with `?format=csv`.

## Migrating `FeeRecord`

A data migration turns each `FeeRecord` into an invoice with one "Term fees (migrated)" line for
`amount_due` and, if `amount_paid > 0`, a payment with method `opening_balance`. `/api/fees/`
(student portal, `FeeRecordViewSet` in `backend/school/views.py`) is re-pointed at finance and
keeps its response shape (term, amount_due, amount_paid, balance), so the student portal keeps
working unchanged. A migration test seeds `FeeRecord`s, migrates, and asserts identical balances.
`FeeRecord` is dropped in the last Phase 5 item.

## Frontend

- `frontend/src/lib/portal.ts`: bursar maps to `/portal/bursar`.
- Bursar portal: dashboard (term KPIs), fee setup, invoices, payments (student search, record,
  receipt), expenses, reports.
- Receipts: printable page using print CSS (no PDF library), reused by the student portal for
  the student's own receipts.
- Admin portal: read-only Finance reports page. Admin user management can create bursar users.
- Charts: token-styled CSS bars; no chart dependency unless reports outgrow them.
- Amounts formatted with the existing `formatKes` in `frontend/src/lib/format.ts`.

## Not in v1

M-Pesa Daraja C2B auto-import + reconciliation, parent role, SMS/email fee reminders,
per-category budgets.
