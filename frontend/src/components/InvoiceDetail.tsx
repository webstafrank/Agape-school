"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { invoiceDetail as copy } from "@/content/finance";
import { ApiError, financeApi, type FeeItem, type Invoice } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/format";
import { formatCents, formatMoney, toCents } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { InvoiceLineForm } from "./InvoiceLineForm";
import { PortalIcon } from "./PortalIcon";
import { VoidInvoicePanel } from "./VoidInvoicePanel";

const when = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

/** One invoice: header, lines, totals from the API, adjustments, void, print. */
export function InvoiceDetail({ id }: { id: number }) {
  const load = useCallback(() => Promise.all([financeApi.invoice(id), financeApi.feeItems()]), [id]);
  const state = useApi(load);

  if (state.status === "error" && state.error instanceof ApiError && state.error.status === 404) {
    return (
      <EmptyState role="alert">
        {copy.notFound}{" "}
        <Link href="/portal/bursar/invoices" className="font-bold text-primary-800 underline">
          {copy.back}
        </Link>
      </EmptyState>
    );
  }
  return (
    <AsyncView state={state} reload={state.reload}>
      {([invoice, items]) => <InvoiceView key={invoice.id} initial={invoice} items={items} />}
    </AsyncView>
  );
}

function InvoiceView({ initial, items }: { initial: Invoice; items: FeeItem[] }) {
  const [invoice, setInvoice] = useState(initial);
  const [notice, setNotice] = useState("");
  const inv = invoice;

  return (
    <article aria-labelledby="invoice-title" className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/portal/bursar/invoices?term=${inv.term.id}`} className="inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2">
          <PortalIcon name="arrow" className="h-5 w-5 rotate-180" />
          {copy.back}
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-300 bg-surface px-5 font-bold text-primary-800 hover:bg-primary-50"
        >
          <PortalIcon name="printer" className="h-5 w-5" />
          {copy.print}
        </button>
      </div>

      {/* Letterhead: printed copies only. */}
      <div className="hidden border-b-2 border-primary-800 pb-3 print:block">
        <p className="font-display text-2xl font-bold text-primary-900">{copy.printedHeading}</p>
        <p className="text-sm text-ink-muted">{copy.printedMotto}</p>
      </div>

      <header className="rounded-2xl border border-surface-border bg-surface p-5 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold tracking-wide text-ink-muted uppercase">{copy.term}: {inv.term.label}</p>
            <h2 id="invoice-title" className="font-display text-3xl font-bold text-primary-900">{inv.number}</h2>
          </div>
          {inv.voided && (
            <span className="rounded-full bg-accent-100 px-3 py-1 text-sm font-bold text-accent-900 ring-1 ring-accent-300">{copy.voidedTitle}</span>
          )}
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.billedTo}</dt>
            <dd className="font-semibold text-primary-900">{inv.student.name}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.admission}</dt>
            <dd>{inv.student.username}</dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.classLabel}</dt>
            <dd>
              {inv.school_class.name} ({inv.grade_label})
            </dd>
          </div>
          <div>
            <dt className="text-sm font-bold text-ink-muted">{copy.issued}</dt>
            <dd>
              {when(inv.issued_at)} {inv.issued_by_name && copy.issuedBy(inv.issued_by_name)}
            </dd>
          </div>
        </dl>
      </header>

      {inv.voided && (
        <section role="note" aria-labelledby="voided-title" className="rounded-2xl border-2 border-accent-300 bg-accent-50 p-5 text-accent-900">
          <h2 id="voided-title" className="text-xl font-bold">{copy.voidedTitle}</h2>
          <p className="mt-1">{copy.voidedBy(inv.voided_at ? when(inv.voided_at) : "", inv.voided_by_name ?? "")}</p>
          <p className="mt-1 font-semibold">{copy.voidedReason(inv.void_reason)}</p>
          <p className="mt-1 text-sm">{copy.voidedNote}</p>
        </section>
      )}

      <section aria-labelledby="lines-title">
        <h2 id="lines-title" className="text-xl font-bold text-primary-900">
          {copy.linesTitle}
          <span className="ml-2 text-base font-normal text-ink-muted">{copy.lineCount(inv.lines.length)}</span>
        </h2>
        <div className="mt-3 max-w-full overflow-x-auto rounded-2xl border border-surface-border bg-surface print:border-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.description}</th>
                <th scope="col" className="px-3 py-3 text-right font-bold text-primary-900">{copy.amount}</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((line) => (
                <tr key={line.id} className="border-t border-surface-border">
                  <th scope="row" className="px-3 py-2 font-normal">
                    <span className="block font-semibold text-primary-900">{line.description}</span>
                    <span className="block text-xs text-ink-muted">
                      {copy.kind[line.kind]}
                      {line.fee_item_name && line.fee_item_name !== line.description ? ` · ${line.fee_item_name}` : ""}
                      <span className="print:hidden">
                        {" · "}
                        {copy.added} {formatDate(line.created_at)}
                        {line.created_by_name ? `, ${line.created_by_name}` : ""}
                      </span>
                    </span>
                  </th>
                  <td className={`px-3 py-2 text-right align-top whitespace-nowrap tabular-nums ${line.kind === "discount" ? "text-accent-800" : "text-ink"}`}>
                    {formatMoney(line.signed_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-primary-800">
              <tr>
                <th scope="row" className="px-3 pt-3 text-right font-semibold text-ink-muted">{copy.charges}</th>
                <td className="px-3 pt-3 text-right whitespace-nowrap tabular-nums">{formatMoney(inv.charges)}</td>
              </tr>
              <tr>
                <th scope="row" className="px-3 text-right font-semibold text-ink-muted">{copy.discounts}</th>
                <td className="px-3 text-right whitespace-nowrap text-accent-800 tabular-nums">{formatCents(-toCents(inv.discounts))}</td>
              </tr>
              <tr>
                <th scope="row" className="px-3 py-3 text-right text-base font-bold text-primary-900">{copy.total}</th>
                <td className={`px-3 py-3 text-right text-lg font-bold whitespace-nowrap tabular-nums ${inv.voided ? "text-ink-muted line-through" : "text-primary-900"}`}>
                  {formatMoney(inv.total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p role="status" aria-live="polite" className="font-semibold text-primary-800 print:hidden">
        {notice}
      </p>

      {!inv.voided && (
        <>
          <section aria-labelledby="adjust-title" className="rounded-2xl bg-surface-muted p-5 print:hidden">
            <h2 id="adjust-title" className="text-xl font-bold text-primary-900">{copy.adjustTitle}</h2>
            <p className="mt-1 mb-4 text-ink-muted">{copy.adjustLead}</p>
            <InvoiceLineForm
              invoice={inv}
              items={items}
              onAdded={(updated) => {
                setInvoice(updated);
                setNotice("");
              }}
            />
          </section>
          <section aria-labelledby="void-title" className="print:hidden">
            <h2 id="void-title" className="text-xl font-bold text-primary-900">{copy.voidTitle}</h2>
            <div className="mt-3">
              <VoidInvoicePanel
                invoice={inv}
                onVoided={(updated) => {
                  setInvoice(updated);
                  setNotice(copy.voided);
                }}
              />
            </div>
          </section>
        </>
      )}
    </article>
  );
}
