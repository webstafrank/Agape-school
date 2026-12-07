"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { methodLabels, paymentList as copy } from "@/content/finance";
import { financeApi, type Payment, type PaymentFilters, type PaymentMethod } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { formatCents, formatMoney } from "@/lib/money";
import { matchesPayment, monthStart, PAYMENT_METHODS, paymentTotals, schoolToday, validDay } from "@/lib/payments";
import { useApi } from "@/lib/useApi";
import { replaceSearch } from "@/lib/url";
import { useUrlText } from "@/lib/useUrlText";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";

type Status = keyof typeof copy.statuses;

const field = "mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm";
const label = "block text-sm font-bold text-primary-900";
const day = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);

/** Reads the filters from the URL; anything malformed falls back to the default. */
function readFilters(params: URLSearchParams, today: string) {
  const rawMethod = params.get("method");
  const rawStatus = params.get("status");
  const rawStudent = params.get("student") ?? "";
  return {
    from: validDay(params.get("from")) ?? monthStart(today),
    to: validDay(params.get("to")) ?? today,
    method: (PAYMENT_METHODS as string[]).includes(rawMethod ?? "") ? (rawMethod as PaymentMethod) : ("" as const),
    // Own keys only: `in` would also accept "constructor".
    status: rawStatus && Object.hasOwn(copy.statuses, rawStatus) ? (rawStatus as Status) : ("all" as Status),
    student: /^[1-9]\d{0,9}$/.test(rawStudent) ? Number(rawStudent) : null,
    /** The search box. Filtered here, not on the server, but kept in the URL like the rest. */
    q: (params.get("q") ?? "").slice(0, 100),
  };
}

type Filters = ReturnType<typeof readFilters>;

/**
 * Every payment in a date range (this month unless the URL says otherwise), filtered by method
 * and status on the server and by a search box here. The header adds up the open payments,
 * per method too, which is the cash-up figure at the end of the day.
 */
export function PaymentList() {
  const params = useSearchParams();
  const [today] = useState(() => schoolToday());
  const f = readFilters(params, today);

  function setFilters(next: Partial<Filters>) {
    const merged = { ...f, ...next };
    const q = new URLSearchParams();
    if (merged.from !== monthStart(today)) q.set("from", merged.from);
    if (merged.to !== today) q.set("to", merged.to);
    if (merged.method) q.set("method", merged.method);
    if (merged.status !== "all") q.set("status", merged.status);
    if (merged.student !== null) q.set("student", String(merged.student));
    if (merged.q.trim()) q.set("q", merged.q);
    const s = q.toString();
    replaceSearch(`/portal/bursar/payments${s ? `?${s}` : ""}`);
  }

  const badRange = f.from > f.to;
  const isDefault =
    f.from === monthStart(today) && f.to === today && !f.method && f.status === "all" && f.student === null && !f.q.trim();

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/portal/bursar/payments/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-6 font-bold text-ink-inverse hover:bg-primary-700"
        >
          <PortalIcon name="banknote" className="h-5 w-5" />
          {copy.newPayment}
        </Link>
      </div>

      <section aria-label={copy.filtersTitle} className="mb-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="payments-from" className={label}>{copy.from}</label>
            <input id="payments-from" type="date" max={today} value={f.from} onChange={(e) => validDay(e.target.value) && setFilters({ from: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="payments-to" className={label}>{copy.to}</label>
            <input id="payments-to" type="date" max={today} value={f.to} onChange={(e) => validDay(e.target.value) && setFilters({ to: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="payments-method" className={label}>{copy.method}</label>
            <select id="payments-method" value={f.method} onChange={(e) => setFilters({ method: e.target.value as PaymentMethod | "" })} className={field}>
              <option value="">{copy.allMethods}</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{methodLabels[m]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="payments-status" className={label}>{copy.status}</label>
            <select id="payments-status" value={f.status} onChange={(e) => setFilters({ status: e.target.value as Status })} className={field}>
              {(Object.keys(copy.statuses) as Status[]).map((s) => (
                <option key={s} value={s}>{copy.statuses[s]}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setFilters({ from: today, to: today })} className="min-h-11 rounded-full border border-primary-300 px-4 text-sm font-bold text-primary-800 hover:bg-primary-50">
            {copy.today}
          </button>
          <button type="button" onClick={() => setFilters({ from: monthStart(today), to: today })} className="min-h-11 rounded-full border border-primary-300 px-4 text-sm font-bold text-primary-800 hover:bg-primary-50">
            {copy.thisMonth}
          </button>
          {!isDefault && (
            <button type="button" onClick={() => replaceSearch("/portal/bursar/payments")} className="min-h-11 px-2 text-sm font-bold text-primary-800 underline">
              {copy.clear}
            </button>
          )}
        </div>
      </section>

      {badRange ? (
        <EmptyState role="status">{copy.badRange}</EmptyState>
      ) : (
        <PaymentsFor
          key={`${f.from}|${f.to}|${f.method}|${f.status}|${f.student}`}
          filters={{
            date_from: f.from,
            date_to: f.to,
            method: f.method || undefined,
            voided: f.status === "all" ? undefined : f.status === "voided",
            student: f.student ?? undefined,
          }}
          query={f.q}
          onQuery={(q) => setFilters({ q })}
          voidedOnly={f.status === "voided"}
          onClearStudent={f.student !== null ? () => setFilters({ student: null }) : undefined}
        />
      )}
    </>
  );
}

type SearchProps = {
  query: string;
  onQuery: (q: string) => void;
  voidedOnly: boolean;
  onClearStudent?: () => void;
};

function PaymentsFor({ filters, ...rest }: { filters: PaymentFilters } & SearchProps) {
  // The parent remounts this (key) whenever a server-side filter changes, so one loader per mount is right.
  const [load] = useState(() => () => financeApi.payments(filters));
  const state = useApi(load);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(payments) => <SearchablePayments payments={payments} {...rest} />}
    </AsyncView>
  );
}

function SearchablePayments({ payments, query: urlQuery, onQuery, voidedOnly, onClearStudent }: { payments: Payment[] } & SearchProps) {
  const wide = useMediaQuery("(min-width: 768px)", true);
  // Typed text stays local so typing never lags and filters at once; it goes to the URL (?q=)
  // straight after (no wait: nothing is fetched), so the search survives a reload, Back from a
  // receipt and a change of date or method. It follows the URL when something else changes it
  // (Clear filters).
  const [query, setQuery] = useUrlText(urlQuery, onQuery, 0);
  const shown = payments.filter((p) => matchesPayment(p, query));
  const totals = paymentTotals(shown);
  const voided = paymentTotals(shown.map((p) => ({ ...p, voided: !p.voided })));
  const studentName = onClearStudent && payments[0] ? payments[0].student.name || payments[0].student.username : null;

  const studentBanner = onClearStudent && (
    <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-primary-50 px-4 py-2 text-primary-900 ring-1 ring-primary-200">
      <span className="font-semibold">{copy.oneStudent(studentName)}</span>
      <button type="button" onClick={onClearStudent} className="min-h-11 text-sm font-bold text-primary-800 underline">
        {copy.allStudents}
      </button>
    </p>
  );

  if (payments.length === 0)
    return (
      <>
        {studentBanner}
        <EmptyState role="status">{copy.none}</EmptyState>
      </>
    );

  const badge = (p: Payment) => (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${p.voided ? "bg-accent-100 text-accent-900 ring-1 ring-accent-300" : "bg-primary-100 text-primary-900"}`}>
      {p.voided ? copy.voided : copy.open}
    </span>
  );
  const href = (p: Payment) => `/portal/bursar/payments/${p.id}`;
  const method = (p: Payment) => methodLabels[p.method] ?? p.method_label;

  return (
    <>
      {studentBanner}
      <div className="mb-4 max-w-md">
        <label htmlFor="payments-search" className={label}>{copy.search}</label>
        <input
          id="payments-search"
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={copy.searchPlaceholder}
          className={field}
        />
      </div>

      <div className="mb-3 rounded-2xl bg-surface-muted p-4">
        <p role="status" aria-live="polite" className="font-semibold text-primary-900">
          {copy.summary(shown.length, payments.length)}
          <span className="ml-2 text-lg font-bold" data-testid="payments-total">
            {/* Void payments received nothing; a voided-only view says how much was voided instead. */}
            {voidedOnly ? copy.voidedTotal(formatCents(voided.total)) : copy.received(formatCents(totals.total))}
          </span>
        </p>
        {totals.byMethod.size > 1 && (
          <p className="mt-1 text-sm text-ink-muted">
            <span className="font-bold">{copy.byMethod}: </span>
            {[...totals.byMethod.entries()].map(([m, t]) => copy.methodLine(methodLabels[m], t.count, formatCents(t.total))).join(" · ")}
          </p>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState role="status">{copy.noMatch}</EmptyState>
      ) : wide ? (
        <div className="relative max-w-full overflow-x-auto rounded-2xl border border-surface-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.receipt}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.date}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.student}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.methodCol}</th>
                <th scope="col" className="px-3 py-3 text-right font-bold text-primary-900">{copy.amount}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.statusCol}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-t border-surface-border hover:bg-primary-50">
                  <td className="px-3 py-2">
                    <Link href={href(p)} aria-label={copy.view(p.receipt_number, p.student.name || p.student.username)} className="inline-flex min-h-11 items-center font-bold whitespace-nowrap text-primary-800 underline underline-offset-2">
                      {p.receipt_number}
                    </Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{day(p.paid_on)}</td>
                  <td className="px-3 py-2">
                    <span className="block font-semibold text-primary-900">{p.student.name || p.student.username}</span>
                    <span className="block text-xs text-ink-muted">{p.student.username}</span>
                  </td>
                  <td className="px-3 py-2">
                    <span className="block">{method(p)}</span>
                    {p.reference && <span className="block font-mono text-xs break-all text-ink-muted">{p.reference}</span>}
                  </td>
                  <td className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${p.voided ? "text-ink-muted line-through" : "font-semibold"}`}>{formatMoney(p.amount)}</td>
                  <td className="px-3 py-2">{badge(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((p) => (
            <li key={p.id}>
              <Link href={href(p)} aria-label={copy.view(p.receipt_number, p.student.name || p.student.username, `${day(p.paid_on)}, ${formatMoney(p.amount)}, ${p.voided ? copy.voided : copy.open}`)} className="block rounded-2xl border border-surface-border bg-surface p-4 hover:bg-primary-50">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-primary-800">{p.receipt_number}</span>
                  {badge(p)}
                </span>
                <span className="mt-1 block font-semibold text-primary-900">{p.student.name || p.student.username}</span>
                <span className="block text-sm text-ink-muted">
                  {p.student.username} · {day(p.paid_on)}
                </span>
                <span className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-sm text-ink-muted">
                    {method(p)}
                    {p.reference && <span className="font-mono break-all"> {p.reference}</span>}
                  </span>
                  <span className={`text-lg tabular-nums whitespace-nowrap ${p.voided ? "text-ink-muted line-through" : "font-bold text-primary-900"}`}>{formatMoney(p.amount)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
