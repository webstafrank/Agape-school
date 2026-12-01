import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { ProfileView } from "@/components/ProfileView";
import { profilePage } from "@/content/portal";

export const metadata: Metadata = { title: profilePage.title };

export default function StudentProfilePage() {
  return (
    <PortalPage title={profilePage.title} lead={profilePage.studentLead}>
      <ProfileView />
    </PortalPage>
  );
}
