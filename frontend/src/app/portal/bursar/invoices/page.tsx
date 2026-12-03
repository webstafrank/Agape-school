import type { Metadata } from "next";
import { Suspense } from "react";
import { InvoiceList } from "@/components/InvoiceList";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.invoices;

export const metadata: Metadata = { title: copy.title };

export default function BursarInvoicesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      {/* InvoiceList reads ?term= via useSearchParams. */}
      <Suspense>
        <InvoiceList />
      </Suspense>
    </PortalPage>
  );
}
