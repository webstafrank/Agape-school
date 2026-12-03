import type { Metadata } from "next";
import { FeeSetup } from "@/components/FeeSetup";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.fees;

export const metadata: Metadata = { title: copy.title };

export default function BursarFeesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <FeeSetup />
    </PortalPage>
  );
}
