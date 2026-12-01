import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentTimetable } from "@/components/StudentTimetable";
import { studentPortal } from "@/content/portal";

const copy = studentPortal.timetable;

export const metadata: Metadata = { title: copy.title };

export default function StudentTimetablePage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentTimetable />
    </PortalPage>
  );
}
