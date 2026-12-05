"use client";

import { accountSummary as copy } from "@/content/finance";
import type { FinanceStudent, Statement } from "@/lib/api";
import { formatCents, formatMoney, toCents } from "@/lib/money";
import type { ApiState } from "@/lib/useApi";

/**
 * The picked student and where their account stands before anything is typed: how much is
 * owed (or held as credit) and which terms still owe, oldest first. Figures come straight from
 * the server's statement; nothing is re-added here except to pick the terms with a balance.
 * If the statement can't load, the payment can still be recorded (the server allocates it).
 */
export function AccountSummary({
  student,
  statement,
  onChange,
}: {
  student: FinanceStudent;
  statement: ApiState<Statement>;
  onChange: () => void;
}) {
  return (
    <section aria-labelledby="account-title" className="rounded-2xl border border-surface-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-ink-muted uppercase">{copy.title}</p>
          <h2 id="account-title" className="font-display text-2xl font-bold break-words text-primary-900">
            {student.name || student.username}
          </h2>
          <p className="text-sm text-ink-muted">
            {copy.admission} {student.username} · {student.school_class?.name ?? copy.noClass}
          </p>
        </div>
        <button
          type="button"
          onClick={onChange}
          className="min-h-11 rounded-full border border-primary-300 px-4 text-sm font-bold text-primary-800 hover:bg-primary-50"
        >
          {copy.change}
        </button>
      </div>

      <div className="mt-4" aria-live="polite">
        {statement.status === "loading" && <p className="text-ink-muted">{copy.loading}</p>}
        {statement.status === "error" && <p role="alert" className="font-semibold text-accent-800">{copy.loadFailed}</p>}
        {statement.status === "ready" && <Balance statement={statement.data} />}
      </div>
    </section>
  );
}

function Balance({ statement }: { statement: Statement }) {
  const balance = toCents(statement.totals.balance);
  const owing = statement.terms.filter((t) => toCents(t.balance) > 0);
  const tone = balance > 0 ? "bg-accent-100 text-accent-900 ring-accent-300" : "bg-primary-50 text-primary-900 ring-primary-200";
  const label = balance > 0 ? copy.owes : balance < 0 ? copy.inCredit : copy.settled;

  return (
    <div className="space-y-3">
      <dl className={`flex flex-wrap items-baseline justify-between gap-2 rounded-xl px-4 py-3 ring-1 ${tone}`}>
        <dt className="font-bold">{label}</dt>
        <dd className="text-2xl font-bold tabular-nums" data-testid="account-balance">
          {balance === 0 ? formatCents(0) : formatCents(Math.abs(balance))}
        </dd>
      </dl>
      {statement.terms.length === 0 && <p className="text-ink-muted">{copy.noInvoices}</p>}
      {balance < 0 && <p className="text-primary-900">{copy.creditNote(formatCents(-balance))}</p>}
      {owing.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-primary-900">{copy.owingTitle}</h3>
          <ul className="mt-1 space-y-1">
            {owing.map((t) => (
              <li key={t.term.id} className="flex flex-wrap justify-between gap-x-4 text-sm">
                <span>{t.term.label}</span>
                <span className="font-semibold tabular-nums">{formatMoney(t.balance)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {statement.terms.length > 0 && (
        <p className="text-sm text-ink-muted">
          {copy.statement}: {copy.billed} {formatMoney(statement.totals.billed)} · {copy.paid} {formatMoney(statement.totals.paid)}
        </p>
      )}
    </div>
  );
}
