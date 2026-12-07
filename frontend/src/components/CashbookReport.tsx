"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { financeReports as copy } from "@/content/finance";
import { type CashbookReport as Report, type CashbookTransaction, financeApi, type ReportPeriod, type Term } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { formatMoney, formatPlain, toCents } from "@/lib/money";
import { schoolToday } from "@/lib/payments";
import {
  cashbookParams,
  cashbookSearch,
  type CashbookView,
  dayOfMonthValue,
  monthValue,
  readCashbook,
  REPORT_PERIODS,
  yearChoices,
} from "@/lib/reports";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";
import { ReportActions } from "./ReportActions";
import { ReportStat } from "./ReportStat";
import { ShareBars } from "./ShareBars";
import { TermPicker } from "./TermPicker";

const field = "mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm sm:w-auto";
const label = "block text-sm font-bold text-primary-900";
const pill = "inline-flex min-h-11 items-center gap-1 rounded-full border border-primary-300 px-4 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50";
const plain = (amount: string) => formatPlain(toCents(amount));
const day = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);
const loadTerms = () => financeApi.terms();

/**
 * Payments and expenses for a day, week, month, term or year (the URL says which), with the
 * totals split by method and category and broken down one unit down. `base` is this page's
 * path (bursar or admin); `linkReceipts` links payments to their receipt (bursar only).
 */
export function CashbookReport({ base, linkReceipts }: { base: string; linkReceipts: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const terms = useApi(loadTerms);
  const parsed = readCashbook(params);
  // A term id that no longer exists (old bookmark, typo) falls back to the current term rather
  // than a permanent "couldn't load" (critic round 1, M3).
  const view =
    parsed.term !== null && terms.status === "ready" && !terms.data.some((t) => t.id === parsed.term)
      ? { ...parsed, term: null }
      : parsed;

  const go = (v: CashbookView) => router.replace(`${base}${cashbookSearch(v)}`, { scroll: false });

  return (
    <>
      <fieldset className="mb-4 print:hidden">
        <legend className={label}>{copy.periodLabel}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {REPORT_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={view.period === p}
              // Keep the day already picked (a week or month around it); a term starts at the current one.
              onClick={() => go({ period: p, date: p === "term" ? null : view.date, term: null })}
              className={`min-h-11 rounded-full px-5 text-sm font-bold ${
                view.period === p ? "bg-primary-800 text-ink-inverse" : "border border-primary-300 text-primary-800 hover:bg-primary-50"
              }`}
            >
              {copy.periods[p]}
            </button>
          ))}
        </div>
      </fieldset>

      {view.period === "term" && terms.status !== "ready" ? (
        // A term report needs the term list first: with no terms there is nothing to ask for.
        <AsyncView state={terms} reload={terms.reload}>{() => null}</AsyncView>
      ) : view.period === "term" && terms.status === "ready" && terms.data.length === 0 ? (
        <EmptyState role="status">{copy.noTerms}</EmptyState>
      ) : (
        <CashbookFor key={cashbookSearch(view)} view={view} terms={terms.status === "ready" ? terms.data : []} go={go} linkReceipts={linkReceipts} />
      )}
    </>
  );
}

function CashbookFor({ view, terms, go, linkReceipts }: { view: CashbookView; terms: Term[]; go: (v: CashbookView) => void; linkReceipts: boolean }) {
  // Remounted (key) whenever the view changes, so one loader per mount is right.
  const [load] = useState(() => () => financeApi.cashbook(cashbookParams(view)));
  const state = useApi(load);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(report) => <CashbookBody report={report} view={view} terms={terms} go={go} linkReceipts={linkReceipts} />}
    </AsyncView>
  );
}

function PeriodControls({ report, terms, go }: { report: Report; terms: Term[]; go: (v: CashbookView) => void }) {
  const period = report.period;
  const at = (date: string | null) => go({ period, date, term: null });
  const today = schoolToday();
  const neighbour = (n: Report["previous"]) =>
    n && go({ period, date: n.date ?? null, term: n.term ?? null });

  let picker;
  if (period === "day" || period === "week") {
    picker = (
      <div>
        <label htmlFor="report-day" className={label}>{period === "day" ? copy.day : copy.weekOf}</label>
        <input id="report-day" type="date" value={report.start} min="2000-01-01" max="2100-12-31"
          onChange={(e) => e.target.value && at(e.target.value)} className={field} />
      </div>
    );
  } else if (period === "month") {
    picker = (
      <div>
        <label htmlFor="report-month" className={label}>{copy.month}</label>
        <input id="report-month" type="month" value={monthValue(report.start)} min="2000-01" max="2100-12"
          onChange={(e) => { const d = dayOfMonthValue(e.target.value); if (d) at(d); }} className={field} />
      </div>
    );
  } else if (period === "year") {
    const year = Number(report.start.slice(0, 4));
    const years = yearChoices(Number(today.slice(0, 4)), terms.map((t) => t.year));
    picker = (
      <div>
        <label htmlFor="report-year" className={label}>{copy.year}</label>
        <select id="report-year" value={year} onChange={(e) => at(`${e.target.value}-01-01`)} className={field}>
          {(years.includes(year) ? years : [year, ...years]).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
    );
  } else if (report.term && terms.length > 0) {
    picker = <TermPicker id="report-term" terms={terms} value={report.term.id} onChange={(id) => go({ period, date: null, term: id })} />;
  }

  return (
    <div className="mb-6 flex flex-wrap items-end gap-3 print:hidden">
      {picker}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!report.previous} onClick={() => neighbour(report.previous)} className={pill}>
          <PortalIcon name="arrow" className="h-4 w-4 rotate-180" />
          {copy.previous}
        </button>
        <button type="button" disabled={!report.next} onClick={() => neighbour(report.next)} className={pill}>
          {copy.next}
          <PortalIcon name="arrow" className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => go({ period, date: null, term: null })} className={pill}>
          {copy.thisPeriod[period]}
        </button>
      </div>
    </div>
  );
}

function CashbookBody({ report, view, terms, go, linkReceipts }: { report: Report; view: CashbookView; terms: Term[]; go: (v: CashbookView) => void; linkReceipts: boolean }) {
  const [hideEmpty, setHideEmpty] = useState(false);
  const net = toCents(report.net);
  // A day with only void entries still lists them (as its CSV does); critic round 1, L4.
  const nothing = report.money_in.count === 0 && report.money_out.count === 0 && !report.transactions?.length;
  const rows = hideEmpty
    ? report.breakdown.filter((b) => toCents(b.money_in) !== 0 || toCents(b.money_out) !== 0)
    : report.breakdown;
  const range = report.start === report.end ? day(report.start) : `${day(report.start)} to ${day(report.end)}`;

  return (
    <>
      <PeriodControls report={report} terms={terms} go={go} />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{report.label}</h2>
          <p className="text-ink-muted">{range}</p>
        </div>
        <ReportActions download={() => financeApi.cashbookCsv(cashbookParams(view))} />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <ReportStat label={copy.moneyIn} value={formatMoney(report.money_in.total)} hint={copy.payments(report.money_in.count)} tone="good" />
        <ReportStat label={copy.moneyOut} value={formatMoney(report.money_out.total)} hint={copy.expenses(report.money_out.count)} />
        <ReportStat label={copy.net} value={formatMoney(report.net)} hint={copy.netHint} tone={net < 0 ? "attention" : "plain"} />
      </div>

      {(report.opening_balances.count > 0 || report.voided.payments + report.voided.expenses > 0) && (
        <ul className="mt-4 space-y-1 text-sm text-ink-muted">
          {report.opening_balances.count > 0 && (
            <li>{copy.openingBalances(formatMoney(report.opening_balances.total), report.opening_balances.count)}</li>
          )}
          {report.voided.payments + report.voided.expenses > 0 && <li>{copy.voidedNote(report.voided.payments, report.voided.expenses)}</li>}
        </ul>
      )}

      {nothing ? (
        <div className="mt-8"><EmptyState role="status">{copy.nothing}</EmptyState></div>
      ) : (
        <>
          <div className="mt-8 grid gap-8 lg:grid-cols-2 print:grid-cols-2">
            <section aria-labelledby="by-method">
              <h3 id="by-method" className="mb-3 text-xl font-bold">{copy.byMethod}</h3>
              {report.money_in.count === 0 ? (
                <p className="text-ink-muted">{copy.noIncome}</p>
              ) : (
                <ShareBars tone="in" countLabel={copy.payments}
                  lines={report.money_in.by_method.map((m) => ({ key: m.method, label: m.label, total: m.total, count: m.count }))} />
              )}
            </section>
            <section aria-labelledby="by-category">
              <h3 id="by-category" className="mb-3 text-xl font-bold">{copy.byCategory}</h3>
              {report.money_out.count === 0 ? (
                <p className="text-ink-muted">{copy.noSpending}</p>
              ) : (
                <ShareBars tone="out" countLabel={copy.expenses}
                  lines={report.money_out.by_category.map((c) => ({ key: String(c.id), label: c.name, total: c.total, count: c.count }))} />
              )}
            </section>
          </div>

          {report.transactions ? (
            <Transactions items={report.transactions} linkReceipts={linkReceipts} />
          ) : (
            <section aria-labelledby="breakdown" className="mt-10 break-inside-avoid-page">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h3 id="breakdown" className="text-xl font-bold">{copy.breakdown[report.period as ReportPeriod]}</h3>
                <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary-900 print:hidden">
                  <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} className="h-5 w-5 accent-primary-700" />
                  {copy.hideEmpty}
                </label>
              </div>
              <div className="overflow-x-auto rounded-xl ring-1 ring-surface-border print:overflow-visible print:ring-0">
                <table className="w-full min-w-[22rem] text-sm tabular-nums">
                  <thead className="bg-surface-muted text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2">{copy.breakdownCols.when}</th>
                      <th scope="col" className="px-3 py-2 text-right">{copy.breakdownCols.in}</th>
                      <th scope="col" className="px-3 py-2 text-right">{copy.breakdownCols.out}</th>
                      <th scope="col" className="px-3 py-2 text-right">{copy.breakdownCols.net}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((b) => {
                      const empty = toCents(b.money_in) === 0 && toCents(b.money_out) === 0;
                      return (
                        <tr key={b.start} className={`border-t border-surface-border ${empty ? "text-ink-muted" : ""}`}>
                          <th scope="row" className="px-3 py-2 text-left font-semibold">{b.label}</th>
                          <td className="px-3 py-2 text-right">{plain(b.money_in)}</td>
                          <td className="px-3 py-2 text-right">{plain(b.money_out)}</td>
                          <td className={`px-3 py-2 text-right ${toCents(b.net) < 0 ? "text-accent-800" : ""}`}>{plain(b.net)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 border-primary-300 font-bold">
                    <tr>
                      <th scope="row" className="px-3 py-2 text-left">{copy.total}</th>
                      <td className="px-3 py-2 text-right">{plain(report.money_in.total)}</td>
                      <td className="px-3 py-2 text-right">{plain(report.money_out.total)}</td>
                      <td className="px-3 py-2 text-right">{plain(report.net)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

function Transactions({ items, linkReceipts }: { items: CashbookTransaction[]; linkReceipts: boolean }) {
  const c = copy.txCols;
  const status = (t: CashbookTransaction) =>
    t.voided ? copy.txVoid : t.opening_balance ? copy.txOpening : null;
  const number = (t: CashbookTransaction) =>
    linkReceipts && t.kind === "payment" ? (
      <Link href={`/portal/bursar/payments/${t.id}`} className="font-bold text-primary-700 underline">{t.number}</Link>
    ) : (
      <span className="font-semibold">{t.number}</span>
    );
  const who = (t: CashbookTransaction) => (t.kind === "payment" ? `${t.party} (${t.admission_no})` : `${t.party}, ${t.detail}`);
  const muted = (t: CashbookTransaction) => (status(t) ? "text-ink-muted line-through decoration-1" : "");

  return (
    <section aria-labelledby="transactions" className="mt-10">
      <h3 id="transactions" className="mb-3 text-xl font-bold">{copy.transactions}</h3>
      {/* Cards on phones, a table from tablets up and on paper. */}
      <ul className="space-y-3 sm:hidden print:hidden">
        {items.map((t) => (
          <li key={`${t.kind}-${t.id}`} className="rounded-xl p-4 ring-1 ring-surface-border">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              {number(t)}
              <strong className={`tabular-nums ${muted(t)}`}>
                {t.money_in ? `+ ${formatMoney(t.money_in)}` : `- ${formatMoney(t.money_out ?? "0")}`}
              </strong>
            </div>
            <p className="mt-1 break-words">{who(t)}</p>
            <p className="text-sm text-ink-muted">{[t.method_label, t.reference].filter(Boolean).join(" · ")}</p>
            {status(t) && <p className="mt-1 text-sm font-bold text-accent-900">{status(t)}</p>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl ring-1 ring-surface-border sm:block print:block print:ring-0">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2">{c.number}</th>
              <th scope="col" className="px-3 py-2">{c.who}</th>
              <th scope="col" className="px-3 py-2">{c.method}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.in}</th>
              <th scope="col" className="px-3 py-2 text-right">{c.out}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={`${t.kind}-${t.id}`} className="border-t border-surface-border align-top">
                <td className="px-3 py-2">
                  {number(t)}
                  {status(t) && <span className="ml-2 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-accent-900">{status(t)}</span>}
                </td>
                <td className="break-words px-3 py-2">{who(t)}</td>
                <td className="px-3 py-2">{t.method_label}{t.reference && <span className="block text-ink-muted">{t.reference}</span>}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${muted(t)}`}>{t.money_in ? plain(t.money_in) : ""}</td>
                <td className={`px-3 py-2 text-right tabular-nums ${muted(t)}`}>{t.money_out ? plain(t.money_out) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
