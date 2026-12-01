import type { Metadata } from "next";
import { PortalFrame } from "@/components/PortalFrame";
import { PortalShell } from "@/components/PortalShell";
import { ProfileView } from "@/components/ProfileView";
import { adminPortal, profilePage } from "@/content/portal";

export const metadata: Metadata = { title: profilePage.title };

export default function AdminProfilePage() {
  return (
    <PortalShell role="admin">
      <PortalFrame eyebrow="Admin portal" nav={adminPortal.nav} title={profilePage.title} lead={profilePage.adminLead}>
        <ProfileView />
      </PortalFrame>
    </PortalShell>
  );
}
