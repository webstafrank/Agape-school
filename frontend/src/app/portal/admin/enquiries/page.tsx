import type { Metadata } from "next";
import { AdminEnquiries } from "@/components/AdminEnquiries";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.enquiries;

export const metadata: Metadata = { title: copy.title };

export default function AdminEnquiriesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AdminEnquiries />
    </PortalPage>
  );
}
