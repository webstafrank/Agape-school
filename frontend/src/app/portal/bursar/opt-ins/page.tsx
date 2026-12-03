import type { Metadata } from "next";
import { OptIns } from "@/components/OptIns";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.optIns;

export const metadata: Metadata = { title: copy.title };

export default function BursarOptInsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <OptIns />
    </PortalPage>
  );
}
