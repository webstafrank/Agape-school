import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceDetail } from "@/components/InvoiceDetail";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.invoice;

export const metadata: Metadata = { title: copy.title };

// Next 16: params is a Promise. Only whole-number ids can be invoices; anything else is a 404.
export default async function BursarInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  return (
    <PortalPage title={copy.title}>
      <InvoiceDetail id={Number(id)} />
    </PortalPage>
  );
}
