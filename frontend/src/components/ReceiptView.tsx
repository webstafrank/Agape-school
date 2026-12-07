import type { ReactNode } from "react";
import { methodLabels, receipt as copy } from "@/content/finance";
import type { Receipt, Statement } from "@/lib/api";
import { formatCents, formatMoney, toCents } from "@/lib/money";
import type { ApiState } from "@/lib/useApi";
import { AmountPanel } from "./AmountPanel";
import { documentDay as day, documentWhen as when, FinanceDocument, type DocumentVoid } from "./FinanceDocument";

export type ReceiptVoid = DocumentVoid;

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
    <FinanceDocument copy={copy} number={r.receipt_number} voided={voided} actions={actions} idPrefix="receipt">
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

      <AmountPanel cents={cents} label={copy.amount} inWordsLabel={copy.inWords} voided={!!voided} testId="receipt">
        {r.transaction_total && toCents(r.transaction_total) !== cents && (
          <p className="mt-2 text-sm text-primary-900">{copy.splitOf(formatMoney(r.transaction_total))}</p>
        )}
      </AmountPanel>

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
    </FinanceDocument>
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
