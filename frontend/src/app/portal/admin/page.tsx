import type { Metadata } from "next";
import { AdminOverview } from "@/components/AdminOverview";
import { portals } from "@/content/portal";

export const metadata: Metadata = { title: portals.admin.title };

export default function AdminPortalPage() {
  return <AdminOverview />;
}
