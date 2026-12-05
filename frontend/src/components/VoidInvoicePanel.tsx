"use client";

import { invoiceDetail as copy } from "@/content/finance";
import { financeApi, type Invoice } from "@/lib/api";
import { VoidPanel } from "./VoidPanel";

/** Voids an invoice (reason required, two steps). Calls `onVoided` with the refreshed invoice. */
export function VoidInvoicePanel({ invoice, onVoided }: { invoice: Invoice; onVoided: (inv: Invoice) => void }) {
  return (
    <VoidPanel
      number={invoice.number}
      copy={copy}
      onVoid={(reason) => financeApi.voidInvoice(invoice.id, reason)}
      onVoided={onVoided}
    />
  );
}
