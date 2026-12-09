import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminUsers } from "@/components/AdminUsers";
import { PortalPage } from "@/components/PortalPage";
import { adminPortal } from "@/content/portal";

const copy = adminPortal.users;

export const metadata: Metadata = { title: copy.title };

export default function AdminUsersPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      {/* Reads ?role= via useSearchParams. */}
      <Suspense>
        <AdminUsers />
      </Suspense>
    </PortalPage>
  );
}
