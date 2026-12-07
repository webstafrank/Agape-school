"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { expenseList as copy, methodLabels } from "@/content/finance";
import { financeApi, type Expense, type ExpenseCategory, type ExpenseFilters, type ExpenseMethod, type ExpenseSummary } from "@/lib/api";
import {
  activeFilterCount,
  defaultExpenseFilters,
  descriptionPreview,
  EXPENSE_METHODS,
  EXPENSE_STATUSES,
  expenseFiltersQuery,
  isChaseView,
  PAYEE_SEARCH_MAX,
  readExpenseFilters,
  rememberListQuery,
  RECEIPT_FILTERS,
  sortCategories,
  toApiFilters,
  type ExpenseListFilters,
  type ExpenseStatus,
  type ReceiptFilter,
} from "@/lib/expenses";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { monthStart, schoolToday, validDay } from "@/lib/payments";
import { useApi, type ApiState } from "@/lib/useApi";
import { replaceSearch } from "@/lib/url";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";

const field = "mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm";
const label = "block text-sm font-bold text-primary-900";
const chip = "min-h-11 rounded-full border border-primary-300 px-4 text-sm font-bold text-primary-800 hover:bg-primary-50";
const day = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);
const BASE = "/portal/bursar/expenses";

// Every category, inactive ones too: old expenses keep them, so the filter must offer them.
const loadCategories = () => financeApi.expenseCategories(true);

/**
 * Every expense in a date range (this month unless the URL says otherwise), newest first,
 * filtered on the server by category, method, status, receipt photo and payee. Every filter
 * lives in the URL, so a reload, Back from a voucher or a shared link shows the same list.
 * The totals come from expenses/summary with the same filters (void vouchers never count),
 * with a one-click view of the receipts still to chase.
 */
export function ExpenseList() {
  const categories = useApi(loadCategories);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`${BASE}/new`}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-6 font-bold text-ink-inverse hover:bg-primary-700"
        >
          <PortalIcon name="cart" className="h-5 w-5" />
          {copy.newExpense}
        </Link>
        <Link href={`${BASE}/categories`} className="inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2">
          <PortalIcon name="folder" className="h-5 w-5" />
          {copy.categoriesLink}
        </Link>
      </div>
      <AsyncView state={categories} reload={categories.reload}>
        {(list) => <FilteredExpenses categories={sortCategories(list)} />}
      </AsyncView>
    </>
  );
}

function FilteredExpenses({ categories }: { categories: ExpenseCategory[] }) {
  const params = useSearchParams();
  const [today] = useState(() => schoolToday());
  const [cleared, setCleared] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const read = readExpenseFilters(params, today);
  // A category id that is not (or no longer) a category is junk too: back to all categories.
  const f: ExpenseListFilters = categories.some((c) => c.id === read.category) ? read : { ...read, category: null };

  function setFilters(next: Partial<ExpenseListFilters>) {
    replaceSearch(`${BASE}${expenseFiltersQuery({ ...f, ...next }, today)}`);
  }

  const d = defaultExpenseFilters(today);
  const badRange = f.from > f.to;
  const query = expenseFiltersQuery(f, today);
  const isDefault = query === "";
  useEffect(() => rememberListQuery(query), [query]);
  const active = activeFilterCount(f, today);
  const narrowed = f.category !== null || f.method !== "" || f.status !== "all" || f.receipt !== "all" || f.payee.trim() !== "";
  const api = toApiFilters(f);

  return (
    <>
      <section aria-label={copy.filtersTitle} className="mb-4 space-y-3">
        {/* On phones the seven filters fold away behind one button (they would push the first
            expense a screen and a half down); from sm up they are always open. */}
        <div className={`flex flex-wrap items-center gap-2 ${isDefault ? "sm:hidden" : ""}`}>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="expense-filters"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`${chip} inline-flex items-center gap-2 sm:hidden`}
          >
            <PortalIcon name="checklist" className="h-4 w-4" />
            {copy.filtersButton(active)}
          </button>
          {!isDefault && (
            <button
              type="button"
              onClick={() => {
                setCleared((n) => n + 1);
                replaceSearch(BASE);
              }}
              className="min-h-11 px-2 text-sm font-bold text-primary-800 underline"
            >
              {copy.clear}
            </button>
          )}
        </div>
        <div id="expense-filters" className={`${filtersOpen ? "block" : "hidden"} space-y-3 sm:block`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <div>
            <label htmlFor="expenses-from" className={label}>{copy.from}</label>
            <input id="expenses-from" type="date" max={today} value={f.from} onChange={(e) => validDay(e.target.value) && setFilters({ from: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="expenses-to" className={label}>{copy.to}</label>
            <input id="expenses-to" type="date" max={today} value={f.to} onChange={(e) => validDay(e.target.value) && setFilters({ to: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="expenses-category" className={label}>{copy.category}</label>
            <select
              id="expenses-category"
              value={f.category === null ? "" : String(f.category)}
              onChange={(e) => setFilters({ category: e.target.value ? Number(e.target.value) : null })}
              className={field}
            >
              <option value="">{copy.allCategories}</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.is_active ? c.name : `${c.name} (${copy.inactive})`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="expenses-method" className={label}>{copy.method}</label>
            <select id="expenses-method" value={f.method} onChange={(e) => setFilters({ method: e.target.value as ExpenseMethod | "" })} className={field}>
              <option value="">{copy.allMethods}</option>
              {EXPENSE_METHODS.map((m) => (
                <option key={m} value={m}>{methodLabels[m]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="expenses-status" className={label}>{copy.status}</label>
            <select id="expenses-status" value={f.status} onChange={(e) => setFilters({ status: e.target.value as ExpenseStatus })} className={field}>
              {EXPENSE_STATUSES.map((s) => (
                <option key={s} value={s}>{copy.statuses[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="expenses-receipt" className={label}>{copy.receipt}</label>
            <select id="expenses-receipt" value={f.receipt} onChange={(e) => setFilters({ receipt: e.target.value as ReceiptFilter })} className={field}>
              {RECEIPT_FILTERS.map((r) => (
                <option key={r} value={r}>{copy.receipts[r]}</option>
              ))}
            </select>
          </div>
          {/* key: Clear filters empties the box too; otherwise the typed text stays put while the URL catches up. */}
          <PayeeSearch key={cleared} value={f.payee} onSearch={(payee) => setFilters({ payee })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setFilters({ from: today, to: today })} className={chip}>
            {copy.today}
          </button>
          <button type="button" onClick={() => setFilters({ from: monthStart(today), to: today })} className={chip}>
            {copy.thisMonth}
          </button>
        </div>
        </div>
      </section>

      {badRange ? (
        <EmptyState role="status">{copy.badRange}</EmptyState>
      ) : (
        <ExpensesFor
          key={JSON.stringify(api)}
          filters={api}
          chase={isChaseView(f)}
          narrowed={narrowed || f.from !== d.from || f.to !== d.to}
          onChase={() => setFilters({ status: "open", receipt: "missing" })}
          onShowAll={() => setFilters({ status: "all", receipt: "all" })}
        />
      )}
    </>
  );
}

/** The payee box: typing stays local (no lag); 300 ms after the last key it goes to the URL. */
function PayeeSearch({ value, onSearch }: { value: string; onSearch: (payee: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onSearch(text), 300);
    return () => clearTimeout(t);
  }, [text, value, onSearch]);
  return (
    <div>
      <label htmlFor="expenses-payee" className={label}>{copy.payee}</label>
      <input
        id="expenses-payee"
        type="search"
        value={text}
        maxLength={PAYEE_SEARCH_MAX}
        autoComplete="off"
        placeholder={copy.payeePlaceholder}
        onChange={(e) => setText(e.target.value)}
        className={field}
      />
    </div>
  );
}

type ForProps = { chase: boolean; narrowed: boolean; onChase: () => void; onShowAll: () => void };

function ExpensesFor({ filters, ...rest }: { filters: ExpenseFilters } & ForProps) {
  // The parent remounts this (key) whenever a filter changes, so one loader per mount is right.
  const [loadList] = useState(() => () => financeApi.expenses(filters));
  const [loadSummary] = useState(() => () => financeApi.expenseSummary(filters));
  const list = useApi(loadList);
  const summary = useApi(loadSummary);
  return (
    <>
      <Totals state={summary} {...rest} />
      <AsyncView state={list} reload={list.reload}>
        {(expenses) => <ExpenseRows expenses={expenses} {...rest} />}
      </AsyncView>
    </>
  );
}

function Totals({ state, chase, onChase, onShowAll }: { state: ApiState<ExpenseSummary> } & ForProps) {
  if (state.status === "loading") return null;
  if (state.status === "error") return <p className="mb-3 text-sm text-ink-muted">{copy.summaryUnavailable}</p>;
  const s = state.data;
  return (
    <section aria-label={copy.summaryTitle} className="mb-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl bg-surface-muted p-4">
        <p className="text-sm font-bold text-ink-muted">{copy.spent}</p>
        <p className="text-2xl font-bold text-primary-900 tabular-nums" data-testid="expenses-total">{formatMoney(s.open_total)}</p>
        <p className="text-sm text-ink-muted" data-testid="expenses-counts">
          {copy.spentNote(s.open_count)}
          {s.voided_count > 0 && ` · ${copy.voidedCount(s.voided_count)}`}
        </p>
      </div>
      <div className={`rounded-2xl p-4 ${s.missing_receipt_count > 0 ? "bg-accent-50 ring-1 ring-accent-200" : "bg-surface-muted"}`}>
        <p className="text-sm font-bold text-ink-muted">{copy.missingTitle}</p>
        <p className={`font-semibold ${s.missing_receipt_count > 0 ? "text-accent-900" : "text-primary-900"}`} data-testid="expenses-missing">
          {copy.missing(s.missing_receipt_count, formatMoney(s.missing_receipt_total))}
        </p>
        {chase ? (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
            <span>{copy.chasing}</span>
            <button type="button" onClick={onShowAll} className="min-h-11 font-bold text-primary-800 underline">
              {copy.showAll}
            </button>
          </p>
        ) : (
          s.missing_receipt_count > 0 && (
            <button type="button" onClick={onChase} className="mt-2 min-h-11 rounded-full border border-accent-300 bg-surface px-4 text-sm font-bold text-accent-800 hover:bg-accent-50">
              {copy.chase}
            </button>
          )
        )}
      </div>
    </section>
  );
}

function ExpenseRows({ expenses, chase, narrowed }: { expenses: Expense[] } & ForProps) {
  const wide = useMediaQuery("(min-width: 768px)", true);

  if (expenses.length === 0)
    return <EmptyState role="status">{chase ? copy.noMissing : narrowed ? copy.noMatch : copy.none}</EmptyState>;

  const href = (e: Expense) => `${BASE}/${e.id}`;
  const method = (e: Expense) => methodLabels[e.method] ?? e.method_label;
  const status = (e: Expense) => (
    <span className="flex flex-wrap gap-1">
      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${e.voided ? "bg-accent-100 text-accent-900 ring-1 ring-accent-300" : "bg-primary-100 text-primary-900"}`}>
        {e.voided ? copy.voided : copy.open}
      </span>
      {!e.voided && (
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${e.has_receipt ? "bg-surface text-ink-muted ring-1 ring-surface-border" : "bg-accent-50 text-accent-900 ring-1 ring-accent-200"}`}>
          <span className="sr-only">{copy.receiptCol}: </span>
          {e.has_receipt ? copy.hasReceipt : copy.noReceipt}
        </span>
      )}
    </span>
  );
  const summaryLine = (e: Expense) => {
    const { first, more } = descriptionPreview(e.description);
    return (
      <span className="block text-xs text-ink-muted" title={e.description}>
        <span className="line-clamp-1 break-words">{first}</span>
        {more > 0 && <span className="font-semibold"> {copy.moreLines(more)}</span>}
      </span>
    );
  };
  const category = (e: Expense) => (
    <>
      {e.category.name}
      {!e.category.is_active && <span className="text-xs text-ink-muted"> ({copy.inactive})</span>}
    </>
  );
  const amountClass = (e: Expense) => (e.voided ? "text-ink-muted line-through" : "font-semibold text-primary-900");

  if (wide)
    return (
      <div className="max-w-full overflow-x-auto rounded-2xl border border-surface-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.voucher}</th>
              <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.paidTo}</th>
              <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.categoryCol}</th>
              <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.methodCol}</th>
              <th scope="col" className="px-3 py-3 text-right font-bold text-primary-900">{copy.amount}</th>
              <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.statusCol}</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className={`border-t border-surface-border hover:bg-primary-50 ${e.voided ? "bg-surface-muted" : ""}`}>
                <td className="px-3 py-2 align-top">
                  <Link href={href(e)} aria-label={copy.view(e.voucher_number, e.payee)} className="inline-flex min-h-11 items-center font-bold whitespace-nowrap text-primary-800 underline underline-offset-2">
                    {e.voucher_number}
                  </Link>
                  <span className="block text-xs whitespace-nowrap text-ink-muted">{day(e.paid_on)}</span>
                </td>
                <td className="max-w-64 px-3 py-2 align-top">
                  <span className="block font-semibold break-words text-primary-900">{e.payee}</span>
                  {summaryLine(e)}
                </td>
                <td className="px-3 py-2 align-top">{category(e)}</td>
                <td className="px-3 py-2 align-top">
                  <span className="block">{method(e)}</span>
                  {e.reference && <span className="block font-mono text-xs break-all text-ink-muted">{e.reference}</span>}
                </td>
                <td className={`px-3 py-2 text-right align-top whitespace-nowrap tabular-nums ${amountClass(e)}`}>{formatMoney(e.amount)}</td>
                <td className="px-3 py-2 align-top">{status(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <ul className="space-y-3">
      {expenses.map((e) => (
        <li key={e.id}>
          <Link
            href={href(e)}
            aria-label={copy.view(
              e.voucher_number,
              e.payee,
              `${day(e.paid_on)}, ${formatMoney(e.amount)}, ${e.voided ? copy.voided : copy.open}${!e.voided && !e.has_receipt ? `, ${copy.receiptCol} ${copy.noReceipt}` : ""}`,
            )}
            className={`block rounded-2xl border border-surface-border p-4 hover:bg-primary-50 ${e.voided ? "bg-surface-muted" : "bg-surface"}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-bold text-primary-800">{e.voucher_number}</span>
              {status(e)}
            </span>
            <span className="mt-1 block font-semibold break-words text-primary-900">{e.payee}</span>
            {summaryLine(e)}
            <span className="mt-1 block text-sm text-ink-muted">
              {day(e.paid_on)} · {category(e)}
            </span>
            <span className="mt-2 flex items-baseline justify-between gap-2">
              <span className="min-w-0 text-sm text-ink-muted">
                {method(e)}
                {e.reference && <span className="font-mono break-all"> {e.reference}</span>}
              </span>
              <span className={`text-lg tabular-nums whitespace-nowrap ${amountClass(e)}`}>{formatMoney(e.amount)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
