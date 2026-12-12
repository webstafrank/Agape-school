import type { Metadata } from "next";
import { AdminTerms } from "@/components/AdminTerms";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.terms;

export const metadata: Metadata = { title: copy.title };

export default function AdminTermsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AdminTerms />
    </PortalPage>
  );
}
