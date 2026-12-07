import type { ReactNode } from "react";
import { site } from "@/content/site";
import { formatDate, formatTime } from "@/lib/format";

/** The void fields every posted finance record carries. */
export type DocumentVoid = { voided_at: string | null; voided_by_name: string | null; void_reason: string };

export type FinanceDocumentCopy = {
  /** "Official receipt", "Payment voucher". */
  title: string;
  /** "Receipt no.", "Voucher no.". */
  number: string;
  voidStamp: string;
  voidedTitle: string;
  voidedBy: (when: string, who: string) => string;
  voidedReason: (why: string) => string;
  voidedNote: string;
};

export const documentWhen = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;
/** "2027-05-10" is a calendar day: format it at noon UTC so no time zone can shift it a day. */
export const documentDay = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);

/**
 * The paper frame shared by the school's printed finance documents (fee receipt, payment
 * voucher): letterhead with motto, document title and number, a VOID stamp and notice (when,
 * who, why) once voided, then the document's own content. `actions` (buttons) sit above it and
 * never print; the portal chrome is print:hidden too, so the document prints on its own.
 * `idPrefix` keeps the heading ids unique ("receipt" gives receipt-number, receipt-voided).
 */
export function FinanceDocument({
  copy,
  number,
  voided,
  actions,
  idPrefix,
  children,
}: {
  copy: FinanceDocumentCopy;
  number: string;
  voided?: DocumentVoid | null;
  actions?: ReactNode;
  idPrefix: string;
  children: ReactNode;
}) {
  return (
    <article aria-labelledby={`${idPrefix}-number`} className="space-y-6 print:mb-0 print:[page:finance-doc]">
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
            blank parts of the document but never sits on top of text (the void reason included). */}
        <div className="relative">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-primary-800 pb-4 print:pb-2">
            <div>
              <p className="font-display text-2xl font-bold text-primary-900 print:text-xl">{site.name}</p>
              <p className="text-sm text-ink-muted italic">{site.motto}</p>
            </div>
            <div className="sm:text-right print:text-right">
              <p className="text-sm font-bold tracking-wide text-ink-muted uppercase">{copy.title}</p>
              <p className="text-xs text-ink-muted">{copy.number}</p>
              <h2
                id={`${idPrefix}-number`}
                aria-label={voided ? `${number} (${copy.voidStamp})` : undefined}
                className="font-display text-2xl font-bold text-primary-900 tabular-nums print:text-xl"
              >
                {number}
              </h2>
            </div>
          </header>

          {voided && (
            <section role="note" aria-labelledby={`${idPrefix}-voided`} className="mt-5 rounded-xl border-2 border-accent-300 bg-accent-50 p-4 text-accent-900 print:mt-3 print:p-2 print:text-sm">
              {/* On paper the title and the when/who share one line (room for the voucher's description). */}
              <h3 id={`${idPrefix}-voided`} className="text-lg font-bold print:mr-2 print:inline print:text-sm">{copy.voidedTitle}</h3>
              <p className="mt-1 print:mt-0 print:inline">{copy.voidedBy(voided.voided_at ? documentWhen(voided.voided_at) : "", voided.voided_by_name ?? "")}</p>
              {voided.void_reason && <p className="mt-1 font-semibold break-words">{copy.voidedReason(voided.void_reason)}</p>}
              <p className="mt-1 text-sm print:mt-0 print:text-xs">{copy.voidedNote}</p>
            </section>
          )}

          {children}
        </div>
      </div>
    </article>
  );
}
