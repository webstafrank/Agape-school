import type { Metadata } from "next";
import { GenerateInvoices } from "@/components/GenerateInvoices";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.generate;

export const metadata: Metadata = { title: copy.title };

export default function BursarGenerateInvoicesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <GenerateInvoices />
    </PortalPage>
  );
}
