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

Added 2026-12-03, at the start of Phase 5 item 3 (payments, receipts, statements):

- **Allocation is oldest debt first, derived, never stored.** Non-void payments, in
  (`paid_on`, id) order, pay non-void invoices in (term start date, `issued_at`, id) order.
  One pure function does it: `finance/allocation.py` `allocate(bills, payments)`, Decimal only,
  table-tested with hand-computed figures plus 500 seeded random accounts checked against the
  invariants. Every view that shows paid, outstanding, balance or credit goes through it
  (`finance/ledger.py`), so voiding an invoice or a payment just recomputes everything.
- **Overpayment is accepted and becomes credit** on the student's account. Credit is not a
  row: it is the money the allocation could not place, and it pays the next invoice issued
  the next time the allocation runs.
- **References**: required for M-Pesa, bank and cheque, optional for cash. Stored normalised:
  NFKC first; M-Pesa and bank then lose every space and invisible character (Unicode Zs, Zl,
  Zp, Cc, Cf: tab, U+00A0, U+200B, U+200D, U+2060, U+FEFF...) and are upper-cased (owner
  decision 3, 2026-12-04); cheque and cash lose format characters and have blanks collapsed.
  The steps repeat until the result stops changing, so normalising is idempotent and the
  stored value, the lock key and the length check are always the same string (a property test
  checks every code point).
  An M-Pesa code must be 10 letters and digits. Cheque numbers are required, never unique
  (different banks). A voided payment's reference can be entered again. At most 60 characters
  once normalised (`REFERENCE_MAX_LENGTH`, one number for `Payment.reference`,
  `ReferenceLock.reference` and the API): a longer one (a pasted bank narration) is a 400 naming
  `reference`, checked in the serializer and again in `Payment.save` before the lock, so the
  shell and admin get a `ValidationError`, never a database error.
- **M-Pesa and bank are one reference namespace** (critic round 2). An M-Pesa paybill into the
  school's bank account shows the M-Pesa code on the bank statement, so the same normalised code
  entered once as M-Pesa and once as bank is the same transaction: the duplicate guard, the
  split rules and the lock below all key on the reference alone, across both methods. Cheques
  stay outside it.
- **Siblings sharing one M-Pesa / bank payment: a guarded split** (owner decision 5,
  2026-12-04). One code may be on several students' receipts (one receipt per child) but never
  twice for one student among open payments, M-Pesa and bank together (model check + partial
  unique index on (reference, student) where method is mpesa or bank, migration 0004). Each part carries `transaction_total`, the whole transaction
  (default: its own amount, which means "not split"). All open parts must carry the same total
  and their amounts may never add up to more. Enforced in `Payment.clean` under a row lock on a
  `ReferenceLock` row per reference (keyed on the reference alone, not the method), taken in
  `Payment.save` before the checks, so two bursars splitting at once cannot overshoot, even with
  some parts typed as M-Pesa and others as bank (PostgreSQL concurrency tests). Errors name the
  earlier receipt(s) and their method. Voiding one part frees its share.
- **FeeRecord migration is full, with checks, and keeps the money** (see "Migrating
  FeeRecord" below).

Added 2026-12-06, at the start of the "Bursar UI: record payments" item:

- **Search the student first.** The bursar finds the student (name or admission no.), sees the
  account balance and each term still owing, then types the payment.
- **After saving, open the receipt** with a Print button and "Record another payment". The print
  dialog never opens by itself.
- **The sibling split is in the UI**: for M-Pesa and bank only, a "covers more than one child"
  tick reveals the whole-transaction amount.

## Payments, receipts and statements (built)

- `Payment` (`finance/models.py`): receipt number `RCT-<year of paid_on>-NNNNN` from
  `DocumentSequence` inside the insert's transaction (gapless, incl. rollbacks and lost
  duplicate races); amount > 0; `paid_on` defaults to today, never in the future; method
  `cash` / `mpesa` / `bank` / `cheque`, plus `opening_balance` which only the FeeRecord
  migration writes (the model refuses it everywhere else). Immutable: no edit or delete via
  API, queryset, `save()` or Django admin; `void(by, reason)` under `select_for_update`, once.
- Double submits: `POST /api/finance/payments/` honours an `Idempotency-Key` header (unique
  per payment). A repeat returns the first receipt (200). Every client field is compared in
  stored form (student, amount, method, reference, paid_on as sent or today when omitted, note,
  transaction_total): any difference is a 400 naming the fields. If that receipt was voided
  since, the repeat is a 409 saying so (never the void receipt as if recorded); a new key
  records it again. `financeApi.recordPayment(data, key)` sends it.
- API: `payments/` (list with `student`, `method`, `voided`, `date_from`, `date_to`; create),
  `payments/<id>/`, `payments/<id>/void/`, `students/<id>/statement/` (bursar; admin read-only).
  Students: `me/statement/`, `me/receipts/`, `me/receipts/<id>/` (own, non-void only; anyone
  else's id is 404). Each payment carries `allocation`: which invoices/terms it paid and any
  part left as credit. That is the current allocation, so it can change later.
- Statement shape (same for bursar, admin and student): `student`, `terms` (oldest first:
  billed, paid, balance, invoices with lines and `paid_by`), `payments` (with what each paid),
  `ledger` (dated entries: invoice issued at its issue-time lines, each later adjustment line
  as its own entry, payments; void entries shown but moving nothing; running balance), and
  `totals` (billed, paid, balance, credit). The last running balance equals `totals.balance`.
- Privacy: nothing student-facing carries a void reason, an internal note or who voided. The
  student's `me/statement/` is the same statement with every `void_reason` blanked (a void
  entry still shows as void); `me/receipts/` never lists void receipts and has no note field;
  `/api/school/fees/` has no such fields. A bursar's reason can name another child.
- `/api/school/fees/` is served from finance (`finance/school_urls.py`, so `school` still
  imports nothing from `finance`) with the old FeeRecord shape: one row per term with a
  non-void invoice, `id` = that invoice's id, `amount_paid` from the allocation. The shape has
  no credit field, so any credit is added to the most recent term's `amount_paid` (a negative
  balance, as FeeRecord showed an overpayment); the row balances always add up to the account
  balance. `updated_at` is the latest event on the student's account, since any payment or
  void can move any term's figures.

## Expenses and expense categories (built)

Owner decisions of 2026-12-04, as built in `finance/models.py` (`Expense`, `ExpenseCategory`):

- **Voucher numbers** `PV-<year of paid_on>-NNNNN` from `DocumentSequence` inside the insert's
  transaction, so the series is gapless per year, including refused entries, rolled-back inserts
  and parallel creates (PostgreSQL concurrency test). A hand-picked number is refused. A voided
  expense keeps its number; the next expense continues the series. PV, RCT and INV are separate
  series.
- **Fields**: category (PROTECT), amount (Decimal 12,2, > 0, DB check constraint; largest is
  9,999,999,999.99, one cent more is a 400), `paid_on` (defaults to today; not in the future,
  not before 2000-01-01), payee (required), method `cash` / `mpesa` / `bank` / `cheque`,
  reference, description (required), `receipt_url` (optional), `recorded_by`, `created_at`, void
  fields. Payee, description, a positive amount and the reference rule are also database check
  constraints. Payee and description are tidied with `normalise_text` (NFKC; invisible format
  characters such as U+200B, U+FEFF and U+00AD removed; every run of blanks one space; repeated
  until stable) before their length is checked, so "Ju\u200bma" is stored as "Juma" and
  `?payee=juma` finds it (the search term is tidied the same way; a raw search term over 400
  characters is a 400 before tidying, so padding can never empty the filter and return every
  expense). The description KEEPS its line breaks (owner decision 2026-12-04: expenses are
  immutable, so an itemised list must not be flattened): `normalise_multiline_text` tidies each
  line, turns every line ending into "\n", drops blank lines at the ends and collapses runs of
  blank lines into one. Text fields must be sent as
  JSON strings: a number is a 400, never coerced to text.
- **Reference rule**: required for M-Pesa, bank and cheque, optional for cash; stored with the
  same `normalise_reference` as payments (M-Pesa/bank upper-cased with every blank and invisible
  character removed; cheque/cash blanks collapsed), at most `REFERENCE_MAX_LENGTH` (60) once
  normalised, checked in the serializer and again in `Expense.save` (a ValidationError, never a
  database error). An M-Pesa reference must be a 10-character code, as for payments. References
  are **not unique** on expenses: one bank transfer or cheque can settle several bills.
- **Category lifecycle**: the bursar adds and renames categories. Names are tidied with
  `normalise_text` (so "Kit\u200bchen" is "Kitchen"), measured AFTER tidying (at most 80
  characters; NFKC can lengthen a name, e.g. "…" becomes "...", and that is a 400, never a
  database error), and unique ignoring case (model check with a message naming the existing
  category, plus a `Lower(name)` unique index as the backstop for parallel adds). A
  category used by any expense, void or not, is never deleted (400 telling the bursar to
  deactivate it; `PROTECT` on every other path; Django admin offers no delete for it). Recording
  an expense and deleting a category take the same row lock on the category, so a delete racing
  the first expense in it ends as a 400 for one side, never a 500. It can be
  deactivated, which hides it from new expenses ("Choose an active category") and from the
  default category list, while old expenses and reports keep showing it; it can be reactivated.
  An unused category may be deleted. Migration `0006` seeds Salaries, Food, Maintenance,
  Utilities, Transport, Supplies (categories only, never expenses); its reverse removes the seeded
  ones no expense uses.
- **Receipt URL rule**: optional. When given: https only, host in `settings.MEDIA_IMAGE_HOSTS`
  (and the per-host path prefix in `MEDIA_IMAGE_PATH_PREFIXES`), at most 500 characters, via
  `core.validators.validate_image_host`, the same rule as gallery images (so `next/image` can
  show it). The validator also refuses anything that could make a browser open a different host
  from the one checked: userinfo (`user:pw@`, any `@` before the host), backslashes
  (`https://evil.com\@res.cloudinary.com/` is evil.com to a browser), whitespace and hidden
  characters (critic round 1; the gallery gets the same protection). The photo itself lives in cloud storage, never in this repo or on this server.
- **Immutable after posting**, exactly like payments: no edit or delete via the API (405), the
  queryset (`update` / `delete` / `bulk_create` raise), `save()` on an existing row (only the
  void fields, only through `void()`) or Django admin (read-only). `void(by, reason)` needs a
  non-blank reason, runs under `select_for_update`, and happens once (a second void is a 400,
  also when two race). A reason of only invisible characters is blank, and a reason that is not
  a JSON string is a 400; both rules apply to invoice and payment voids too (`is_blank_text`,
  `StrictCharField` on the shared `VoidSerializer`). A real reason is stored as typed (trimmed).
- **API**: `expenses/` (list newest first by `paid_on`, then id; one query whatever the length;
  filters `category`, `method`, `voided`, `has_receipt`, `date_from`, `date_to`, `payee`
  (case-insensitive contains); junk values are a 400 naming the filter), `expenses/<id>/`,
  `expenses/<id>/void/`, and `expenses/summary/` (same filters; `count`, `open_count`,
  `open_total`, `voided_count`, `missing_receipt_count`, `missing_receipt_total`, where
  "missing receipt" means open expenses with no receipt photo, the ones the bursar chases).
  Money is a string with 2 dp; totals are summed in the database as Decimal. Each expense carries
  `voucher_number`, `category` `{id, name, is_active}`, `has_receipt`, `recorded_by_name`.
  `POST expenses/` honours an `Idempotency-Key` header with the payments semantics: a replay with
  the same body (compared in stored form) returns the original voucher (200), any changed field is
  a 400 naming it, and a replay after that voucher was voided is a 409.
  `expense-categories/` lists active categories (`?include_inactive=true` for all), each with
  `expense_count` (void expenses included) and `can_delete`; `POST` adds; `PATCH` renames or
  (de)activates (detail routes reach inactive categories too); `DELETE` only while unused.
- **Permissions**: bursar full; admin read-only (every write 403); staff and students 403 on every
  expense and category route (expenses are never student-visible); signed out 401. The routes
  are in the finance permission sweep and the bursar allowlist, and mutation tests prove the
  sweep fails if either expense view's permissions are loosened.
- Frontend contract: `financeApi.expenses`, `expenseSummary`, `expense`,
  `recordExpense(data, key)`, `voidExpense`, `expenseCategories(includeInactive)`,
  `createExpenseCategory`, `updateExpenseCategory`, `deleteExpenseCategory`. The bursar's expense
  pages are described in "Bursar expenses screens (built)" below.

## Bursar expenses screens (built)

Owner decisions of 2026-12-07: the receipt is an optional pasted cloud-storage link (no upload
pipeline); saving opens the printable payment voucher with a Print button (no auto-print) and
prepared / approved / received-by signature lines; categories have their own page. Admin sees
spending through the finance reports, not these pages. No backend change.

- **Sidebar "Money out"** (after "Money in") and three dashboard tiles: Record an expense (this
  month's open total from `expenses/summary`), Expenses (receipts still to chase this month),
  Expense categories (active count).
- **`/portal/bursar/expenses/new`** (`RecordExpense`, `ExpenseForm`): active categories only
  (none active: a link to add one); amount (parsed to cents, never a float, shown in words as
  typed); payee; method; reference with the payment rule (required for M-Pesa/bank/cheque,
  M-Pesa 10 characters, at most 60; `referenceProblem` in `lib/payments.ts` is shared);
  date (today in Nairobi by default, not in the future, not before 2000); description
  (multi-line, line breaks kept); optional receipt link (https only, no blanks, userinfo or
  backslash; the allowed-host rule stays the server's and its message lands under the field).
  Every rule lives in `lib/expenses.ts` (`checkExpense`), unit-tested. Idempotency is the
  payments contract: one key per form, kept on a lost answer or 5xx, kept on a field refusal,
  renewed after success and on 409 (`classifyRecordError`, shared with payments).
- **`/portal/bursar/expenses/[id]`** (`ExpenseVoucher`, `VoucherView`): PV number, payee, date,
  category (marked if since deactivated), method and reference, amount in figures and words,
  description with its line breaks, the receipt link (new tab, `rel="noopener noreferrer"`; its
  address prints on paper), three signature blocks, recorded by. On paper (portal chrome and
  buttons `print:hidden`; named page `@page finance-doc { size: A4; margin: 10mm }` in
  `globals.css`, applied only to finance documents) the description gets the room the other
  fields leave: `lib/voucherPrint.ts` estimates their printed height from per-character widths
  measured in the print font and print-layout heights measured in Chrome, then picks the largest
  type and fewest columns that fit (14, 12, then 11px, never smaller; up to 48 columns; a line is
  never split across columns; a blank line prints as a half-line gap; text is never cut). Verified
  one page, see below. Known limit: if every other field is at its maximum length AND typed in
  the widest character (200 W payee, 300 W void reason, a 450 W receipt path), those fields alone
  fill an A4 page at 8pt or more and the voucher runs onto a second sheet (unit-tested, not
  reachable with real text). "All expenses" goes back
  to the list with the filters last used (`rememberListQuery` / `lastListHref`, sessionStorage,
  filter values only, re-read through `readExpenseFilters` so junk gives the plain list). Void reuses `VoidPanel` (reason required, blank or
  invisible-only refused, confirm button naming the PV); the page turns VOID in place. No edit or
  delete control exists. The receipt and the voucher share `FinanceDocument` (letterhead, number,
  VOID stamp and notice) and `AmountPanel` (figures and words).
- **`/portal/bursar/expenses`** (`ExpenseList`): newest first as the server sends; filters date
  range, category (inactive ones included, marked), method, status, receipt (has/missing) and
  payee (server search, 300 ms after typing stops), all in the URL (`readExpenseFilters` /
  `expenseFiltersQuery`; junk values and unknown category ids fall back to the default). Totals
  come from `expenses/summary` with the same filter object as the list: open total and count,
  voided count, missing receipts count and total, and "Show only these" (status open + receipt
  missing, dates kept). Voided rows are struck through and never counted. Table from 768px,
  cards on phones; the first description line shows with "+N more lines". On phones the filters
  fold behind a "Filters (N on)" button (`activeFilterCount`); from 640px they are always shown.
  Filters write the URL with `replaceSearch` (`lib/url.ts`, `window.history.replaceState`):
  under Next 16.2.10 `router.replace` to the same path with a new query did nothing after a hard
  load that already had a query, so the filters looked dead. The payment and invoice lists had
  the same bug and use the same helper. The payee box (and the payments search box) use
  `useUrlText` (`lib/useUrlText.ts`): typing stays local, the URL follows after 300 ms (payments:
  at once), and when the URL changes from elsewhere (Clear filters, Back) the box takes the new
  value and drops any write still waiting, so a cleared search never comes back. Each filter
  change asks the server once for the list and once for the totals; in a browser on the usual
  origin each new query URL also costs one CORS preflight (OPTIONS) per request until cached.
- **What was checked against the real backend** (2026-12-07, production build of this branch on a
  spare port, pointed at the scratch API; Chrome run with web security off because that API's
  CORS allows only the usual frontend origin): after a hard load with a query, changing a filter
  changed both the URL and the rows on the expense, payment and invoice lists; Today and Clear
  filters work; a reload keeps the filters; a filtered list matched the API's own answer for the
  same filters. Clear filters empties the payee box for good (typed, typed then cleared within
  300 ms, and after a hard load of `?payee=njeri`), and the payments search box likewise. A filter
  change sent exactly two GETs (list and summary). Print, through Chrome's print-to-PDF at A4 with
  the CSS page size, at A4 with Chrome's default margins, and on Letter paper with the CSS page
  size preferred (it still came out A4: the named page applies), each of these printed to exactly
  one page: open and voided vouchers with 20, 22, 30 and 60 itemised lines, 250 one-character
  lines and 333 lines alternating with blank ones; the same open and voided with every other field
  at its server maximum (200-character payee, 60-digit cheque reference, 80-character category,
  500-character receipt link, KES 9,999,999,999.99, 300-character void reason) for a 500-character
  12-line description, 22, 60, 250 and 333 lines, seven 70-W lines and one 500-W token; and an
  open and a voided payment receipt. Smallest type on any of them 8.25pt. A non-finance page
  printed on Letter stayed Letter. At 375, 768, 1024 and 1280 the lists do not scroll sideways,
  even with a 60-character unbroken payee and an 80-character category (the table scrolls inside
  its own box); no console errors. Everything else (form rules, idempotency handling, categories
  page) is covered by the unit tests against a mocked `financeApi`, not by a live run.
- **`/portal/bursar/expenses/categories`** (`ExpenseCategoriesManager`): every category with its
  usage count; add, rename, deactivate/reactivate; Delete only while `can_delete`, otherwise
  "Deactivate it instead"; duplicate or too-long names and a delete that lost the race to a first
  expense show the server's message under the field or row.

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
5. **Duplicate guard:** M-Pesa and bank references (one namespace) are unique per student among
   non-void payments (partial unique constraint), so the same code cannot be entered twice for a
   child, whichever of the two methods it is typed under; siblings share one only as a guarded
   split.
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
| `ExpenseCategory` | name (unique ignoring case), `is_active`, created_at; deleted only while unused |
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
`me/statement`, `me/receipts/<id>`, and reports `reports/cashbook/` and `reports/balances/`,
each with `?format=csv`. As built (2026-12-06) the four planned reports are two: the cashbook
covers expenses by category and income vs expenditure (by month for a year, by any period), and
balances covers the term summary and defaulters (`status=owing`). See "Reports (built)".

## Migrating `FeeRecord`

A data migration turns each `FeeRecord` into an invoice with one "Term fees (migrated)" line for
`amount_due` and, if `amount_paid > 0`, a payment with method `opening_balance`. `/api/fees/`
(student portal, `FeeRecordViewSet` in `backend/school/views.py`) is re-pointed at finance and
keeps its response shape (term, amount_due, amount_paid, balance), so the student portal keeps
working unchanged. A migration test seeds `FeeRecord`s, migrates, and asserts identical balances.
`FeeRecord` is dropped in the last Phase 5 item.

As built (`finance/fee_records.py`, data migration `finance.0003`):

Every shilling a FeeRecord recorded as paid moves into finance. Each record ends in one state
(`MigratedFeeRecord.outcome`, one audit row per FeeRecord with a snapshot of its amounts):

- **complete**: an invoice with one "Term fees (migrated)" charge for `amount_due` (none when
  it is 0: a zero-total invoice) and, when `amount_paid > 0`, an `opening_balance` payment that
  `applies_to` that invoice. The allocation pays an opening balance into its own invoice first
  (owner decision 1), so the term keeps its exact amount_due / amount_paid / balance.
- **kept_finance_invoice** (owner decision 4, KEEP THE MONEY): finance had already invoiced
  that student + term. That invoice stays the bill; the FeeRecord's `amount_due` is not migrated
  (listed in the report); its `amount_paid` moves as an opening balance earmarked to the
  existing invoice. Nothing is billed twice and no paid money disappears. A record that waited
  for a class (below) and whose term finance billed meanwhile also ends here: its money had
  already moved as unearmarked credit, so the report names the term's open finance invoice and
  says the receipt is credit that pays the oldest debt.
- **awaiting_class**: no class can be found for the student. `amount_paid` moves now as an
  opening-balance credit (no earmark; it pays the student's oldest debt); `amount_due` waits.
  Once an admin places the student in a class, `fee_records_report --migrate` issues the
  invoice and the record becomes complete.
- **Nothing moved** (stays a FeeRecord, listed with the reason): `not_a_student`,
  `negative_amount`.
- **Overpaid** records (paid > due) migrate as complete; the term shows fully paid and the
  excess is credit that clears the student's oldest other debt (owner decision 2). The report
  keeps listing them after the migration, every outcome included: an overpaid clash
  (kept_finance_invoice) is listed too, marked with its outcome (its money sits on the kept
  invoice; whatever exceeds that invoice's total is credit).

Class and dates: the invoice's class is the class on the student's results for that term
(else any result that year, else the current class if it is in that year, else the current
class as a last resort). Migrated invoices never lock a fee table
(`FeeStructureQuerySet._locking_invoices`): their amounts came from FeeRecords, not a fee table,
and their grade can be a guess for past terms, so locking would freeze the wrong grade's table.
They still count as "already invoiced" when the bursar generates that term. `issued_at` is the
term's start when that is past, else the migration moment; an opening balance is `paid_on` the
term's end date when that is past, else the migration day, so its receipt lands in that year's
RCT series and the statement ledger reads in date order. Rows are recorded under an inactive,
password-less `finance-migration` account.

**Deploy gate.** After `migrate` on a deploy, run:

    python manage.py fee_records_report --check

It exits 1 while anything blocks: a record that moved nothing but has money on it, a record
awaiting a class with an unpaid `amount_due`, or a record that could move but has not. The
report (plain, or `--json`) lists each with the reason, the credit receipt, the kept invoice
number and the overpaid records, plus "paid money recorded on FeeRecords" against "moved into
finance". Fix what it lists (place students in classes), run `fee_records_report --migrate`,
and do not call the deploy done until `--check` passes.

Until a no-class record is finished, that student's Fees page shows no row for the term (no
invoice exists yet); the money is on their statement as credit.

- Reversible only while it has migrated nothing; afterwards, void instead (numbers are issued).
- `FeeRecord` is read-only in Django admin: editing one would change nothing a student sees.

## Frontend

- `frontend/src/lib/portal.ts`: bursar maps to `/portal/bursar`.
- Bursar portal: dashboard (term KPIs), fee setup, invoices, payments (student search, record,
  receipt), expenses, reports.
- Receipts: printable page using print CSS (no PDF library), reused by the student portal for
  the student's own receipts.
- Admin portal: read-only Finance reports page. Only a superuser creates a bursar
  or resets a bursar's password (owner decision 2026-12-25, `backend/adminapi/account_rules.py`): whoever
  sets that password can sign in as the bursar and write finance. Portal admins may still edit a bursar's
  details and deactivate one; only a superuser switches it back on. When a role is changed to bursar in
  Django admin, reset that account's password too: whoever created it saw the first one.
- Charts: token-styled CSS bars; no chart dependency unless reports outgrow them.
- Amounts formatted with the existing `formatKes` in `frontend/src/lib/format.ts`.

### Payment screens (built)

- Pages: `/portal/bursar/payments/new` (record), `/portal/bursar/payments` (list),
  `/portal/bursar/payments/<id>` (receipt, print, void); `/portal/student/receipts` and
  `/portal/student/receipts/<id>`. Sidebar group "Money in"; dashboard tiles show today's receipt
  count and takings (open payments dated today, school time zone).
- Record (`RecordPayment` → `StudentSearch`, `AccountSummary`, `PaymentForm`): search is
  debounced (250 ms, at least 2 characters, first 20 shown; stale answers dropped). The server's
  `GET students/?q=` matches every word against first name, last name and admission no., so
  "Jane Wanjiru" finds her (at most 5 words).
- Rules live in `frontend/src/lib/payments.ts` (pure, unit-tested): `checkPayment` mirrors the
  server (amount via `parseMoney`; reference required except cash; M-Pesa code 10 letters/digits
  after removing blanks; 60 characters once normalised; date not after today in Africa/Nairobi;
  transaction total only when the split is ticked and only for M-Pesa/bank, never below the
  amount). `creditPreview` shows, before saving, how much becomes credit.
- Double submits: one Idempotency-Key per form (`newIdempotencyKey`, with a `getRandomValues`
  fallback for plain-http LANs where `crypto.randomUUID` is missing). No answer or a 5xx keeps
  the key, so pressing Record again returns the receipt already issued. A 409 (that receipt was
  voided since) gets a new key. A 400 on `idempotency_key` (the key already made a receipt with
  other details) stops and offers "Check today's payments" or an explicit "record it" with a new
  key. Field errors from the server land under their field; the first problem gets focus.
- Receipt (`ReceiptView`, shared): letterhead, number, date, student, method + reference, amount
  in figures and in words (`amountInWords`: "Kenya Shillings ... and Cents ... Only", so "Five Hundred and Fifty Cents" can never be misread as 550, integer
  maths), what it paid (current allocation) and the account balance now. A void receipt shows a
  VOID stamp and the reason (bursar only); the office note is on screen for the bursar, never on
  paper and never sent to students. Prints on one A4 page (portal chrome is `print:hidden`).
- Void: `VoidPanel` is the shared two-step void (reason required) used by invoices and receipts.
- **CORS**: `CORS_ALLOW_HEADERS` includes `idempotency-key`. Without it the browser's preflight
  blocked every payment and expense POST from the Vercel origin while all API tests passed (found
  by the 2026-12-06 browser check; `finance/test_cors.py`).

### Reports (built)

Owner decisions 2026-12-06: the bursar reports payments and expenses by day, week, month, term
and year, and sees every student's balance and arrears; the admin sees the same pages read only.
Breakdown is the next unit down; weeks run Monday to Sunday; arrears are what is still owed on
terms before the selected one; exports are CSV and print (no new dependency).

API (`finance/reports.py` does the maths, `finance/report_views.py` parses input and renders):

- `GET reports/cashbook/?period=day|week|month|term|year&date=YYYY-MM-DD` (or `&term=<id>`).
  Default: this month; `period=term` without `term` uses the current term (else the one running
  today, else the latest started). Ranges are inclusive: a week is the Monday-Sunday around
  `date`, a term is its own `start_date..end_date`, a year is 1 Jan..31 Dec. Answers `label`,
  `start`, `end`, `previous`/`next` (query for the neighbouring period, null at the ends),
  `money_in` (total, count, `by_method` with every enterable method, zeros included),
  `money_out` (total, count, `by_category` largest first, `by_method`), `net`,
  `opening_balances`, `voided` counts, `breakdown` (day: the day; week and month: per day; term:
  per Monday week, the first and last clipped to the term; year: per month) and, for
  `period=day` only, `transactions` (every payment and expense, void ones listed and marked).
- `GET reports/balances/?term=<id>&grade=&school_class=&status=owing|arrears|credit|clear&q=&sort=balance|arrears|name|class`.
  One row per student with any invoice or payment (left students too, marked
  `is_active: false`), current class, and: `billed`, `paid`, `term_outstanding` (the selected
  term's open invoices, paid as the allocation applies money), `arrears` (outstanding on terms
  that started before it), `later` (outstanding on terms after it, when looking back),
  `outstanding`, `credit`, `balance`. `summary` adds up the rows returned. `sort=class` follows
  school order (PP1 first), students with no class last. `q` (at most 100 characters, no
  control characters but tab/CR/LF) matches every one of its first 5 words against name or
  admission no.; words split on `SEARCH_BLANKS` (Python and JavaScript whitespace combined),
  the same rule as the screen's `matchesStudent`, so the CSV always holds the rows shown.
- Every finance `date`, `date_from` and `date_to` parameter is strictly `YYYY-MM-DD`; week
  dates such as `2027-W01-1` are a 400.
- Both take `?format=csv`: `text/csv`, UTF-8 with a BOM (Excel), `Content-Disposition:
  attachment; filename=...`, built from the same dict as the JSON. Text cells starting with
  `= + - @`, tab or CR get a leading apostrophe (CSV formula injection); money is never touched,
  so a negative net stays a number. Errors stay JSON. The browser must send
  `Accept: text/csv, application/json`: DRF answers `format=csv` with 406 when Accept lists JSON
  only. `CORS_EXPOSE_HEADERS` includes `content-disposition`, or a cross-origin page cannot read
  the file name.

Definitions, and where they break:

- Money in = non-void payments by `paid_on`. Opening balances (FeeRecord money migrated in) were
  not received in any period, so they get their own line and never count as money in. A payment
  dated in the past moves that past period's figures; reports are always "as recorded now".
- Every balance figure comes from `finance.ledger.accounts_for` (one allocation, oldest debt
  first), so a row always equals the student's statement `totals.balance` (tested per row).
  balance = arrears + term_outstanding + later - credit. Credit only exists once every open
  invoice is paid, so a row never has both outstanding and credit.
- "Before the selected term" compares term `start_date`. Two terms starting on the same day
  would put each other's debt in `later`, not `arrears`; terms never overlap in practice.
- The balances query count is constant in the number of students (tested).
- Permissions: bursar and admin GET; admin writes 403, bursar writes 405 (no handler); staff and
  students 403; signed out 401. Both routes are in the finance sweep and the bursar allowlist,
  with a mutation test proving the sweep notices loosened report permissions.

Frontend: `/portal/bursar/reports` and `/portal/bursar/reports/balances` (sidebar group
"Reports", two dashboard tiles); `/portal/admin/finance` and `/portal/admin/finance/balances`
(admin tab "Finance", overview tile, "Read only" note, no links into bursar pages).
`CashbookReport` keeps the period in the URL and draws its date, month, term or year picker from
the server's answer, so the picker always matches the figures. `BalancesReport` loads one term
once and filters, sorts and sums on screen (`lib/reports.ts`, integer cents, same rules as the
server), with the filters in the URL; Download CSV sends the same filters, so the file holds
the rows on screen. Both print on A4 with the portal chrome hidden.

## Not in v1

M-Pesa Daraja C2B auto-import + reconciliation, parent role, SMS/email fee reminders,
per-category budgets.
