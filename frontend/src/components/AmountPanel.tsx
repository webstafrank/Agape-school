import type { ReactNode } from "react";
import { amountInWords, formatCents, type Cents } from "@/lib/money";

/**
 * The amount on a printed finance document, in figures and in words (as on a Kenyan cheque),
 * struck through once the document is void. `testId` prefixes the two figures for tests
 * ("receipt" gives receipt-amount and receipt-words). `children` adds a line underneath.
 */
export function AmountPanel({
  cents,
  label,
  inWordsLabel,
  voided = false,
  testId,
  children,
}: {
  cents: Cents;
  label: string;
  inWordsLabel: string;
  voided?: boolean;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <div className="mt-6 rounded-xl bg-primary-50 p-4 ring-1 ring-primary-200 print:mt-3 print:bg-surface print:px-3 print:py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-bold text-primary-900">{label}</p>
        <p className={`text-3xl font-bold tabular-nums print:text-2xl ${voided ? "text-ink-muted line-through" : "text-primary-900"}`} data-testid={`${testId}-amount`}>
          {formatCents(cents)}
        </p>
      </div>
      <p className="mt-2 text-sm text-ink-muted print:mt-1">{inWordsLabel}</p>
      <p className="font-semibold text-primary-900" data-testid={`${testId}-words`}>{amountInWords(cents)}</p>
      {children}
    </div>
  );
}
