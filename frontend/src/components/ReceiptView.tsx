import type { ReactNode } from "react";
import { methodLabels, receipt as copy } from "@/content/finance";
import { site } from "@/content/site";
import type { Receipt, Statement } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/format";
import { amountInWords, formatCents, formatMoney, toCents } from "@/lib/money";
import type { ApiState } from "@/lib/useApi";

export type ReceiptVoid = { voided_at: string | null; voided_by_name: string | null; void_reason: string };

const when = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;
/** "2027-05-10" is a calendar day: format it at noon UTC so no time zone can shift it a day. */
const day = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);

/**
 * One fee receipt, laid out like the paper receipt a Kenyan school office issues: letterhead,
 * number, who it is for, the amount in figures and in words, how it was paid, who received it,
 * what it paid off, and the account balance now. Shared by the bursar (who also passes `voided`
 * and `note`) and the student (who never gets either). Prints on one page: the portal chrome is
 * print:hidden and `actions` (buttons) are left off paper.
 */
export function ReceiptView({
  receipt: r,
  voided,
  note,
  balance,
  actions,
}: {
  receipt: Receipt;
  voided?: ReceiptVoid | null;
  note?: string;
  balance?: ApiState<Statement>;
  actions?: ReactNode;
}) {
  const cents = toCents(r.amount);
  const applied = r.allocation.applied;
  const credit = toCents(r.allocation.credit);

  return (
    <article aria-labelledby="receipt-number" className="space-y-6">
      {actions && <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">{actions}</div>}

      <div className="relative overflow-hidden rounded-2xl border border-surface-border bg-surface p-5 sm:p-8 print:rounded-none print:border-0 print:p-0">
        {voided && (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-xl border-8 border-accent-700 px-6 font-display text-7xl font-bold tracking-widest text-accent-700 opacity-30 select-none sm:text-8xl print:opacity-40"
          >
            {copy.voidStamp}
          </p>
        )}

        {/* Positioned after the stamp, so the content paints over it: the stamp shows through the
            blank parts of the receipt but never sits on top of text (the void reason included). */}
        <div className="relative">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-primary-800 pb-4">
          <div>
            <p className="font-display text-2xl font-bold text-primary-900">{site.name}</p>
            <p className="text-sm text-ink-muted italic">{site.motto}</p>
          </div>
          <div className="sm:text-right print:text-right">
            <p className="text-sm font-bold tracking-wide text-ink-muted uppercase">{copy.title}</p>
            <p className="text-xs text-ink-muted">{copy.number}</p>
            <h2
              id="receipt-number"
              aria-label={voided ? `${r.receipt_number} (${copy.voidStamp})` : undefined}
              className="font-display text-2xl font-bold text-primary-900 tabular-nums"
            >
              {r.receipt_number}
            </h2>
          </div>
        </header>

        {voided && (
          <section role="note" aria-labelledby="receipt-voided" className="mt-5 rounded-xl border-2 border-accent-300 bg-accent-50 p-4 text-accent-900">
            <h3 id="receipt-voided" className="text-lg font-bold">{copy.voidedTitle}</h3>
            <p className="mt-1">{copy.voidedBy(voided.voided_at ? when(voided.voided_at) : "", voided.voided_by_name ?? "")}</p>
            {voided.void_reason && <p className="mt-1 font-semibold">{copy.voidedReason(voided.void_reason)}</p>}
            <p className="mt-1 text-sm">{copy.voidedNote}</p>
          </section>
        )}

        <dl className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.receivedFrom}</dt>
            <dd className="text-lg font-semibold break-words text-primary-900">{r.student.name || r.student.username}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.admission}</dt>
            <dd>{r.student.username}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.date}</dt>
            <dd>{day(r.paid_on)}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.method}</dt>
            <dd>
              {methodLabels[r.method] ?? r.method_label}
              {r.reference && (
                <>
                  {" · "}
                  <span className="sr-only">{copy.reference} </span>
                  <span className="font-mono break-all">{r.reference}</span>
                </>
              )}
            </dd>
          </div>
        </dl>

        <div className="mt-6 rounded-xl bg-primary-50 p-4 ring-1 ring-primary-200 print:bg-surface">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-bold text-primary-900">{copy.amount}</p>
            <p className={`text-3xl font-bold tabular-nums ${voided ? "text-ink-muted line-through" : "text-primary-900"}`} data-testid="receipt-amount">
              {formatCents(cents)}
            </p>
          </div>
          <p className="mt-2 text-sm text-ink-muted">{copy.inWords}</p>
          <p className="font-semibold text-primary-900" data-testid="receipt-words">{amountInWords(cents)}</p>
          {r.transaction_total && toCents(r.transaction_total) !== cents && (
            <p className="mt-2 text-sm text-primary-900">{copy.splitOf(formatMoney(r.transaction_total))}</p>
          )}
        </div>

        {!voided && (
          <section aria-labelledby="receipt-paid" className="mt-6">
            <h3 id="receipt-paid" className="font-bold text-primary-900">{copy.paidTitle}</h3>
            {applied.length === 0 && credit > 0 ? (
              <p className="mt-1 text-sm">{copy.nothingYet}</p>
            ) : (
              <table className="mt-2 w-full text-left text-sm">
                <tbody>
                  {applied.map((a) => (
                    <tr key={a.invoice} className="border-t border-surface-border">
                      <th scope="row" className="py-1.5 pr-3 font-normal">{copy.paidInvoice(a.invoice_number, a.term.label)}</th>
                      <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{formatMoney(a.amount)}</td>
                    </tr>
                  ))}
                  {credit > 0 && (
                    <tr className="border-t border-surface-border">
                      <th scope="row" className="py-1.5 pr-3 font-normal">{copy.credit}</th>
                      <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{formatCents(credit)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            <p className="mt-1 text-xs text-ink-muted">{copy.allocationNote}</p>
          </section>
        )}

        {balance && !voided && <BalanceLine state={balance} />}

        {note && (
          <p className="mt-6 rounded-xl bg-surface-muted p-3 text-sm print:hidden">
            <span className="font-bold">{copy.note}: </span>
            <span className="whitespace-pre-line">{note}</span>
          </p>
        )}

        <footer className="mt-8 flex flex-wrap items-end justify-between gap-4 border-t border-surface-border pt-4 text-sm">
          <div>
            <p className="text-ink-muted">{copy.receivedBy}</p>
            <p className="font-semibold text-primary-900">{r.received_by_name ?? ""}</p>
          </div>
          <div className="text-right text-ink-muted">
            <p>{copy.issued(when(r.created_at))}</p>
            <p className="font-semibold text-primary-900">{copy.thanks}</p>
          </div>
        </footer>
        </div>
      </div>
    </article>
  );
}

function BalanceLine({ state }: { state: ApiState<Statement> }) {
  if (state.status === "loading") return null;
  if (state.status === "error") return <p className="mt-4 text-sm text-ink-muted print:hidden">{copy.balanceUnavailable}</p>;
  const b = toCents(state.data.totals.balance);
  return (
    <p className="mt-4 flex flex-wrap justify-between gap-2 border-t border-surface-border pt-3" data-testid="receipt-balance">
      <span className="font-bold text-primary-900">{copy.balanceTitle}</span>
      <span className={`font-bold tabular-nums ${b > 0 ? "text-accent-900" : "text-primary-900"}`}>
        {b > 0 ? copy.balanceOwes(formatCents(b)) : b < 0 ? copy.balanceCredit(formatCents(-b)) : copy.balanceSettled}
      </span>
    </p>
  );
}
