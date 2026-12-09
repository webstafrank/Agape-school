import type { Metadata } from "next";
import { AdminClasses } from "@/components/AdminClasses";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.classes;

export const metadata: Metadata = { title: copy.title };

export default function AdminClassesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <AdminClasses />
    </PortalPage>
  );
}
