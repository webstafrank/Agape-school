import type { ReactNode } from "react";
import { methodLabels, voucher as copy } from "@/content/finance";
import type { Expense } from "@/lib/api";
import { amountInWords, toCents } from "@/lib/money";
import { descriptionBudget, descriptionLines, descriptionPrintClass, descriptionPrintLayout } from "@/lib/voucherPrint";
import { AmountPanel } from "./AmountPanel";
import { documentDay as day, documentWhen as when, FinanceDocument } from "./FinanceDocument";

const SIGNERS = ["preparedBy", "approvedBy", "receivedBy"] as const;

/**
 * One payment voucher, laid out like the paper PV a Kenyan school office files with the
 * supplier's receipt: letterhead, PV number, who was paid, when, the category, how and with
 * which reference, the amount in figures and words, what it was for (line breaks kept, so an
 * itemised list stays a list), the receipt photo link, and three signature blocks (prepared,
 * approved, received). Voided: stamped VOID with when, who and why. Prints on one A4 page for
 * any description the server accepts (descriptionPrintLayout grades its type and columns); the
 * portal chrome and `actions` are print:hidden.
 */
export function VoucherView({ expense: e, actions }: { expense: Expense; actions?: ReactNode }) {
  const method = methodLabels[e.method] ?? e.method_label;
  // A long itemised description (up to 500 characters, up to ~333 lines) prints in graded type
  // and, when it needs to, in columns, inside the room the other fields leave on the page, so the
  // voucher always fits one A4 page. Nothing is cut.
  const layout = descriptionPrintLayout(
    e.description,
    descriptionBudget({
      payee: e.payee,
      category: e.category.is_active ? e.category.name : `${e.category.name} ${copy.categoryInactive}`,
      method: e.reference ? `${method} · ${e.reference}` : method,
      voided: e.voided
        ? { heading: `${copy.voidedTitle} ${copy.voidedBy(e.voided_at ? when(e.voided_at) : "", e.voided_by_name ?? "")}`, reason: copy.voidedReason(e.void_reason) }
        : null,
      receipt: e.receipt_url || copy.noReceipt,
      words: amountInWords(toCents(e.amount)),
    }),
  );
  return (
    <FinanceDocument copy={copy} number={e.voucher_number} voided={e.voided ? e : null} actions={actions} idPrefix="voucher">
      <dl className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 print:mt-3 print:grid-cols-[9rem_1fr_1fr] print:gap-x-4 print:gap-y-1 print:text-sm">
        <div className="sm:col-span-2 print:col-span-3">
          <dt className="text-sm font-bold text-ink-muted">{copy.paidTo}</dt>
          <dd className="text-lg font-semibold wrap-anywhere text-primary-900 print:text-base">{e.payee}</dd>
        </div>
        <div>
          <dt className="text-sm font-bold text-ink-muted">{copy.date}</dt>
          <dd>{day(e.paid_on)}</dd>
        </div>
        <div>
          <dt className="text-sm font-bold text-ink-muted">{copy.category}</dt>
          <dd className="wrap-anywhere">
            {e.category.name}
            {!e.category.is_active && <span className="ml-1 text-sm text-ink-muted">{copy.categoryInactive}</span>}
          </dd>
        </div>
        <div className="sm:col-span-2 print:col-span-1">
          <dt className="text-sm font-bold text-ink-muted">{copy.method}</dt>
          <dd>
            {method}
            {e.reference && (
              <>
                {" · "}
                <span className="sr-only">{copy.reference} </span>
                <span className="font-mono break-all">{e.reference}</span>
              </>
            )}
          </dd>
        </div>
      </dl>

      <AmountPanel cents={toCents(e.amount)} label={copy.amount} inWordsLabel={copy.inWords} voided={e.voided} testId="voucher" />

      <section aria-labelledby="voucher-description" className="mt-6 print:mt-3">
        <h3 id="voucher-description" className="font-bold text-primary-900">{copy.description}</h3>
        {/* pre-line keeps the bursar's line breaks (the server keeps them too) and still wraps long lines. */}
        <p className="mt-1 break-words whitespace-pre-line text-ink print:hidden" data-testid="voucher-description">
          {e.description}
        </p>
        {/* Paper copy: one block per line, so a line is never split between two columns. */}
        <div
          aria-hidden="true"
          className={`mt-1 hidden text-ink print:block ${descriptionPrintClass(layout)}`}
          data-testid="voucher-description-print"
        >
          {descriptionLines(e.description).map((line, i) => (
            // A blank line is a half-line gap on paper (it separates groups of items).
            <span key={i} className={line ? "block break-inside-avoid wrap-anywhere" : "block h-[0.5lh]"}>
              {line}
            </span>
          ))}
        </div>
      </section>

      <section aria-labelledby="voucher-receipt" className="mt-6 print:mt-3">
        <h3 id="voucher-receipt" className="font-bold text-primary-900">{copy.receipt}</h3>
        {e.receipt_url ? (
          <p className="mt-1">
            <a
              href={e.receipt_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-bold text-primary-800 underline underline-offset-2 print:hidden"
            >
              {copy.receiptLink}
              <span className="sr-only"> {copy.receiptNewTab}</span>
            </a>
            {/* On paper a link can't be clicked: print where the photo is instead (the link text is screen only). */}
            <span className="hidden break-all text-ink-muted print:block print:text-[11px] print:leading-[14px]">{e.receipt_url}</span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">{copy.noReceipt}</p>
        )}
      </section>

      <div className="mt-8 grid gap-6 border-t border-surface-border pt-4 sm:grid-cols-3 print:mt-4 print:break-inside-avoid print:grid-cols-3 print:gap-4 print:pt-2" data-testid="voucher-signatures">
        {SIGNERS.map((who) => (
          <div key={who} className="text-sm">
            <p className="font-bold text-primary-900">{copy[who]}</p>
            {[copy.signName, copy.signature, copy.signDate].map((line) => (
              <p key={line} className="mt-4 flex items-end gap-2 print:mt-2">
                <span className="shrink-0 text-ink-muted">{line}</span>
                <span className="min-h-6 flex-1 border-b border-ink-muted font-semibold text-primary-900 print:min-h-5">
                  {who === "preparedBy" && line === copy.signName ? (e.recorded_by_name ?? "") : ""}
                </span>
              </p>
            ))}
          </div>
        ))}
      </div>

      <p className="mt-6 text-right text-xs text-ink-muted print:mt-2">{copy.recorded(when(e.created_at), e.recorded_by_name ?? "")}</p>
    </FinanceDocument>
  );
}
