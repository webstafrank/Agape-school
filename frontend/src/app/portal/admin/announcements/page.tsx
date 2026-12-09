import type { Metadata } from "next";
import { AnnouncementManager } from "@/components/AnnouncementManager";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.announcements;

export const metadata: Metadata = { title: copy.title };

export default function AdminAnnouncementsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AnnouncementManager schoolWide manageAll />
    </PortalPage>
  );
}
