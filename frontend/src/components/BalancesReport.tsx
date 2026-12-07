"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { financeReports, gradeLabels } from "@/content/finance";
import { type BalanceRow, type BalanceSort, type BalanceStatus, type BalancesReport as Report, financeApi, type Grade, type Term } from "@/lib/api";
import { GRADES } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { formatCents, formatPlain, toCents } from "@/lib/money";
import {
  BALANCE_SORTS,
  BALANCE_STATUSES,
  balanceTotals,
  balancesParams,
  balancesSearch,
  type BalancesView,
  classOptions,
  filterBalances,
  MIN_YEAR,
  readBalances,
  sortBalances,
} from "@/lib/reports";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { ReportActions } from "./ReportActions";
import { ReportStat } from "./ReportStat";
import { TermPicker } from "./TermPicker";

const copy = financeReports.balance;
const field = "mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm";
const label = "block text-sm font-bold text-primary-900";
const plain = (amount: string) => formatPlain(toCents(amount));
const loadTerms = () => financeApi.terms();

/**
 * Every student fee account, seen from one term: billed and paid this term, this term's balance,
 * arrears (earlier terms), credit and the whole balance. One request per term; grade, class,
 * status, search and sort are applied here and kept in the URL. The CSV holds the same rows.
 * `linkStudents` links each student to their payments (bursar only).
 */
export function BalancesReport({ base, linkStudents }: { base: string; linkStudents: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const terms = useApi(loadTerms);
  const parsed = readBalances(params);
  // An unknown term id falls back to the current term instead of a dead end (critic round 1, M3).
  const view =
    parsed.term !== null && terms.status === "ready" && !terms.data.some((t) => t.id === parsed.term)
      ? { ...parsed, term: null }
      : parsed;
  const go = (next: Partial<BalancesView>) =>
    router.replace(`${base}${balancesSearch({ ...view, ...next })}`, { scroll: false });

  // The term list first: with no terms there is nothing to report on (the API would answer 400).
  if (terms.status !== "ready") return <AsyncView state={terms} reload={terms.reload}>{() => null}</AsyncView>;
  if (terms.data.length === 0) return <EmptyState role="status">{financeReports.noTerms}</EmptyState>;
  return (
    <BalancesFor
      key={view.term ?? "current"}
      view={view}
      terms={terms.data}
      go={go}
      linkStudents={linkStudents}
    />
  );
}

function BalancesFor({ view, ...rest }: { view: BalancesView; terms: Term[]; go: (v: Partial<BalancesView>) => void; linkStudents: boolean }) {
  const [load] = useState(() => () => financeApi.balances(view.term === null ? {} : { term: view.term }));
  const state = useApi(load);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(report) => <BalancesBody report={report} view={view} {...rest} />}
    </AsyncView>
  );
}

function BalancesBody({ report, view: asked, terms, go, linkStudents }: { report: Report; view: BalancesView; terms: Term[]; go: (v: Partial<BalancesView>) => void; linkStudents: boolean }) {
  // Typed text stays local so typing never lags; every change also goes to the URL (?q=).
  const [query, setQuery] = useState(asked.q);
  // A grade or class from the URL that none of this term's students are in is ignored, so the
  // dropdowns always show the filter actually applied (critic round 1, L1).
  const grades = GRADES.filter((g) => report.rows.some((r) => r.school_class?.grade === g));
  const grade = asked.grade && grades.includes(asked.grade) ? asked.grade : null;
  const classes = classOptions(report.rows, grade);
  const view = { ...asked, grade, cls: asked.cls !== null && classes.some((c) => c.id === asked.cls) ? asked.cls : null };
  const live = { ...view, q: query };
  const shown = sortBalances(filterBalances(report.rows, live), view.sort);
  const t = balanceTotals(shown);
  const filtered = view.grade !== null || view.cls !== null || view.status !== null || query.trim() !== "";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="print:hidden">
          {terms.length > 0 && (
            <TermPicker id="balances-term" label={copy.term} terms={terms} value={report.term.id} onChange={(id) => go({ term: id, cls: null })} />
          )}
        </div>
        <ReportActions download={() => financeApi.balancesCsv(balancesParams(live, report.term.id))} />
      </div>

      <h2 className="text-2xl font-bold">{report.term.label}</h2>
      <p className="mb-6 text-ink-muted">{copy.asAt(formatDate(`${report.as_at}T12:00:00Z`))}</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
        <ReportStat label={copy.owed} value={formatCents(t.outstanding)} hint={copy.owedHint(t.owing)} tone={t.outstanding > 0 ? "attention" : "plain"} />
        <ReportStat label={copy.arrears} value={formatCents(t.arrears)} hint={copy.arrearsHint(t.withArrears)} />
        <ReportStat label={copy.thisTerm} value={formatCents(t.termOutstanding)} hint={copy.thisTermHint(formatCents(t.billed), formatCents(t.paid))} />
        <ReportStat label={copy.credit} value={formatCents(t.credit)} hint={copy.creditHint(t.inCredit)} tone="good" />
      </div>
      <p className="mt-3 text-sm text-ink-muted">
        {copy.definition}{" "}
        {t.credit > 0 && copy.netOf(formatCents(t.outstanding), formatCents(t.credit), formatCents(t.balance))}
      </p>

      <section aria-label={copy.filters}className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 print:hidden">
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="balances-q" className={label}>{copy.search}</label>
          <input id="balances-q" type="search" value={query} maxLength={100} placeholder={copy.searchPlaceholder}
            onChange={(e) => { setQuery(e.target.value); go({ q: e.target.value }); }} className={field} />
        </div>
        <div>
          <label htmlFor="balances-grade" className={label}>{copy.grade}</label>
          <select id="balances-grade" value={view.grade ?? ""} onChange={(e) => go({ grade: (e.target.value || null) as Grade | null, cls: null })} className={field}>
            <option value="">{copy.allGrades}</option>
            {grades.map((g) => <option key={g} value={g}>{gradeLabels[g]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="balances-class" className={label}>{copy.cls}</label>
          <select id="balances-class" value={view.cls ?? ""} onChange={(e) => go({ cls: e.target.value ? Number(e.target.value) : null })} className={field}>
            <option value="">{copy.allClasses}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="balances-status" className={label}>{copy.status}</label>
          <select id="balances-status" value={view.status ?? ""} onChange={(e) => go({ status: (e.target.value || null) as BalanceStatus | null })} className={field}>
            <option value="">{copy.statuses.all}</option>
            {BALANCE_STATUSES.map((s) => <option key={s} value={s}>{copy.statuses[s]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="balances-sort" className={label}>{copy.sort}</label>
          <select id="balances-sort" value={view.sort} onChange={(e) => go({ sort: e.target.value as BalanceSort })} className={field}>
            {BALANCE_SORTS.map((s) => <option key={s} value={s}>{copy.sorts[s]}</option>)}
          </select>
        </div>
      </section>

      <div className="mt-4 mb-3 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="font-semibold text-primary-900">{copy.summary(shown.length, report.rows.length)}</p>
        {filtered && (
          <button type="button" onClick={() => { setQuery(""); go({ grade: null, cls: null, status: null, q: "" }); }}
            className="min-h-11 px-2 text-sm font-bold text-primary-800 underline print:hidden">
            {copy.clear}
          </button>
        )}
      </div>

      {report.rows.length === 0 ? (
        <EmptyState role="status">{copy.none}</EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState role="status">{copy.noMatch}</EmptyState>
      ) : (
        <BalanceRows rows={shown} totals={t} linkStudents={linkStudents} />
      )}
    </>
  );
}

function StudentName({ row, link }: { row: BalanceRow; link: boolean }) {
  const s = row.student;
  return (
    <>
      {link ? (
        // Every payment the student ever made, not just this month's (critic round 1, M2): a
        // debtor's link must never read as "never paid".
        <Link href={`/portal/bursar/payments?student=${s.id}&from=${MIN_YEAR}-01-01`} aria-label={copy.payments(s.name)} className="font-bold text-primary-700 underline">
          {s.name}
        </Link>
      ) : (
        <span className="font-bold">{s.name}</span>
      )}
      <span className="block text-sm text-ink-muted">
        {s.admission_no}
        {!s.is_active && <span className="ml-2 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-accent-900">{copy.left}</span>}
      </span>
    </>
  );
}

function BalanceCell({ row }: { row: BalanceRow }) {
  const balance = toCents(row.balance);
  const later = toCents(row.later);
  return (
    <>
      <span className={balance > 0 ? "font-bold text-accent-800" : ""}>
        {balance < 0 ? copy.creditOf(formatPlain(-balance)) : plain(row.balance)}
      </span>
      {later > 0 && <span className="block text-xs text-ink-muted">{copy.laterShort(formatPlain(later))}</span>}
    </>
  );
}

function BalanceRows({ rows, totals, linkStudents }: { rows: BalanceRow[]; totals: ReturnType<typeof balanceTotals>; linkStudents: boolean }) {
  const c = copy.cols;
  const cls = (r: BalanceRow) => r.school_class?.name ?? copy.noClass;
  return (
    <>
      {/* Cards on phones; a table from tablets up and on paper. */}
      <ul className="space-y-3 md:hidden print:hidden">
        {rows.map((r) => (
          <li key={r.student.id} className="rounded-xl p-4 ring-1 ring-surface-border">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words"><StudentName row={r} link={linkStudents} /></div>
              <div className="text-right tabular-nums"><BalanceCell row={r} /></div>
            </div>
            <p className="mt-1 text-sm text-ink-muted">{cls(r)}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
              <dt className="text-ink-muted">{c.termBalance}</dt><dd className="text-right">{plain(r.term_outstanding)}</dd>
              <dt className="text-ink-muted">{c.arrears}</dt><dd className="text-right">{plain(r.arrears)}</dd>
              <dt className="text-ink-muted">{c.billed}</dt><dd className="text-right">{plain(r.billed)}</dd>
              <dt className="text-ink-muted">{c.paid}</dt><dd className="text-right">{plain(r.paid)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl ring-1 ring-surface-border md:block print:block print:overflow-visible print:ring-0">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-surface-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2">{c.student}</th>
              <th scope="col" className="px-3 py-2">{c.cls}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.billed}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.paid}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.termBalance}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.arrears}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.balance}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.student.id} className="border-t border-surface-border align-top">
                <th scope="row" className="break-words px-3 py-2 text-left font-normal"><StudentName row={r} link={linkStudents} /></th>
                <td className="px-3 py-2">{cls(r)}</td>
                <td className="px-3 py-2 text-right">{plain(r.billed)}</td>
                <td className="px-3 py-2 text-right">{plain(r.paid)}</td>
                <td className="px-3 py-2 text-right">{plain(r.term_outstanding)}</td>
                <td className="px-3 py-2 text-right">{plain(r.arrears)}</td>
                <td className="px-3 py-2 text-right"><BalanceCell row={r} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-primary-300 font-bold">
            <tr>
              <th scope="row" colSpan={2} className="px-3 py-2 text-left">{financeReports.total}</th>
              <td className="px-3 py-2 text-right">{formatPlain(totals.billed)}</td>
              <td className="px-3 py-2 text-right">{formatPlain(totals.paid)}</td>
              <td className="px-3 py-2 text-right">{formatPlain(totals.termOutstanding)}</td>
              <td className="px-3 py-2 text-right">{formatPlain(totals.arrears)}</td>
              <td className="px-3 py-2 text-right">{formatPlain(totals.balance)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
