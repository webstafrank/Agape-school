import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentResults } from "@/components/StudentResults";
import { studentPortal } from "@/content/portal";

const copy = studentPortal.results;

export const metadata: Metadata = { title: copy.title };

export default function StudentResultsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentResults />
    </PortalPage>
  );
}
