import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentFees } from "@/components/StudentFees";
import { studentPortal } from "@/content/portal";

const copy = studentPortal.fees;

export const metadata: Metadata = { title: copy.title };

export default function StudentFeesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentFees />
    </PortalPage>
  );
}
