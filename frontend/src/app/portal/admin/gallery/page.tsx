import type { Metadata } from "next";
import { AdminGallery } from "@/components/AdminGallery";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.gallery;

export const metadata: Metadata = { title: copy.title };

export default function AdminGalleryPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AdminGallery />
    </PortalPage>
  );
}
