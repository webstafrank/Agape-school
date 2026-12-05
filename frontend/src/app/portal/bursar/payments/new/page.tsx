import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { RecordPayment } from "@/components/RecordPayment";
import { financePages } from "@/content/finance";

const copy = financePages.newPayment;

export const metadata: Metadata = { title: copy.title };

export default function BursarNewPaymentPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <RecordPayment />
    </PortalPage>
  );
}
