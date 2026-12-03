import type { Metadata } from "next";
import { FeeItemsSetup } from "@/components/FeeItemsSetup";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.feeItems;

export const metadata: Metadata = { title: copy.title };

export default function BursarFeeItemsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <FeeItemsSetup />
    </PortalPage>
  );
}
