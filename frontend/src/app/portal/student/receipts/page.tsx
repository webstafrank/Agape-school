import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { StudentReceipts } from "@/components/StudentReceipts";
import { myReceipts as copy } from "@/content/finance";

export const metadata: Metadata = { title: copy.title };

export default function StudentReceiptsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <StudentReceipts />
    </PortalPage>
  );
}
