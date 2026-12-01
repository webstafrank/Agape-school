import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentAnnouncements } from "@/components/StudentAnnouncements";
import { studentPortal } from "@/content/portal";

const copy = studentPortal.announcements;

export const metadata: Metadata = { title: copy.title };

export default function StudentAnnouncementsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentAnnouncements />
    </PortalPage>
  );
}
