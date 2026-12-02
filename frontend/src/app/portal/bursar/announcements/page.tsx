import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentAnnouncements } from "@/components/StudentAnnouncements";
import { bursarPortal } from "@/content/portal";

const copy = bursarPortal.announcements;

export const metadata: Metadata = { title: copy.title };

// Read-only list; the backend returns only school-wide announcements to the bursar.
export default function BursarAnnouncementsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentAnnouncements />
    </PortalPage>
  );
}
