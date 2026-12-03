import Link from "next/link";
import { generate as copy, gradeLabels, skipReasons } from "@/content/finance";
import type { GenerateInvoicesReport, Grade, SkipReason, Term } from "@/lib/api";
import { GRADES } from "@/lib/finance";
import { PortalIcon } from "./PortalIcon";

const REASONS = Object.keys(skipReasons) as SkipReason[];

const gradeName = (g: Grade | null) => (g ? gradeLabels[g] : copy.unassigned);

/**
 * What "generate invoices" did, with nothing hidden: how many were created,
 * already invoiced and skipped; new invoices per grade; every skip reason in plain
 * words with what to do about it; the named list of skipped students; and a
 * warning for opt-ins that couldn't be billed because they have no price.
 */
export function GenerateReport({ report, term }: { report: GenerateInvoicesReport; term: Term }) {
  const byGrade = GRADES.filter((g) => report.created_by_grade[g]);
  const reasons = REASONS.filter((r) => report.skipped[r]);

  const stat = (label: string, n: number, tone: string) => (
    <div className={`rounded-2xl border p-4 ${tone}`}>
      <dt className="text-sm font-bold">{label}</dt>
      <dd className="mt-1 font-display text-4xl font-bold tabular-nums">{n}</dd>
    </div>
  );

  return (
    <section aria-labelledby="generate-report-title" className="space-y-6">
      <h2 id="generate-report-title" className="text-2xl font-bold text-primary-900">
        {copy.reportTitle(term.label)}
      </h2>

      <dl className="grid gap-3 sm:grid-cols-3">
        {stat(copy.created, report.created, "border-primary-200 bg-primary-50 text-primary-900")}
        {stat(copy.already, report.already_invoiced, "border-surface-border bg-surface text-primary-900")}
        {stat(copy.skipped, report.skipped_total, report.skipped_total ? "border-accent-300 bg-accent-50 text-accent-900" : "border-surface-border bg-surface text-primary-900")}
      </dl>

      {report.created === 0 && report.skipped_total === 0 && report.already_invoiced > 0 && (
        <p className="rounded-xl bg-primary-50 px-4 py-3 font-semibold text-primary-900">{copy.nothingNew}</p>
      )}

      {report.opt_ins_not_priced > 0 && (
        <p role="alert" className="flex gap-3 rounded-xl border border-accent-300 bg-accent-50 px-4 py-3 text-accent-900">
          <PortalIcon name="tag" className="mt-0.5 h-5 w-5" />
          <span className="font-semibold">{copy.optInsNotPriced(report.opt_ins_not_priced)}</span>
        </p>
      )}

      {byGrade.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-primary-900">{copy.byGradeTitle}</h3>
          <table className="mt-2 w-full max-w-sm text-left">
            <thead>
              <tr className="border-b border-surface-border text-sm text-ink-muted">
                <th scope="col" className="py-2 pr-4 font-bold">{copy.grade}</th>
                <th scope="col" className="py-2 text-right font-bold">{copy.count}</th>
              </tr>
            </thead>
            <tbody>
              {byGrade.map((g) => (
                <tr key={g} className="border-b border-surface-border">
                  <th scope="row" className="py-2 pr-4 font-semibold text-primary-900">{gradeLabels[g]}</th>
                  <td className="py-2 text-right tabular-nums">{report.created_by_grade[g]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reasons.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-primary-900">{copy.reasonsTitle}</h3>
          <ul className="mt-2 space-y-2">
            {reasons.map((r) => (
              <li key={r} className="rounded-xl border border-surface-border bg-surface px-4 py-3">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold text-primary-900">{skipReasons[r].label}</span>
                  <span className="rounded-full bg-accent-100 px-2.5 py-0.5 text-sm font-bold text-accent-900 tabular-nums">
                    {copy.students}: {report.skipped[r]}
                  </span>
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  <span className="font-semibold">{copy.whatToDo}:</span> {skipReasons[r].fix}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.skipped_students.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-primary-900">{copy.skippedListTitle}</h3>
          <div className="mt-2 max-w-full overflow-x-auto rounded-2xl border border-surface-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-bold text-primary-900">{copy.student}</th>
                  <th scope="col" className="px-3 py-2 font-bold text-primary-900">{copy.grade}</th>
                  <th scope="col" className="px-3 py-2 font-bold text-primary-900">{copy.reason}</th>
                </tr>
              </thead>
              <tbody>
                {report.skipped_students.map((s) => (
                  <tr key={s.id} className="border-t border-surface-border">
                    <th scope="row" className="px-3 py-2 font-semibold text-primary-900">{s.name}</th>
                    <td className="px-3 py-2 whitespace-nowrap">{gradeName(s.grade)}</td>
                    <td className="px-3 py-2">{skipReasons[s.reason]?.label ?? s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-sm text-ink-muted">{copy.safeAgain}</p>

      <Link
        href={`/portal/bursar/invoices?term=${term.id}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-6 py-2.5 font-bold text-ink-inverse hover:bg-primary-700"
      >
        {copy.viewInvoices(term.label)}
        <PortalIcon name="arrow" className="h-5 w-5" />
      </Link>
    </section>
  );
}
