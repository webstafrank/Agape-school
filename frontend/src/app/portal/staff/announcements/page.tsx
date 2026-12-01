import type { Metadata } from "next";
import { AnnouncementManager } from "@/components/AnnouncementManager";
import { PortalPage } from "@/components/PortalPage";
import { staffPortal } from "@/content/portal";

const copy = staffPortal.announcements;

export const metadata: Metadata = { title: copy.title };

export default function StaffAnnouncementsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AnnouncementManager />
    </PortalPage>
  );
}
