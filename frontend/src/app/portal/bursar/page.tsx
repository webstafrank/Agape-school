import type { Metadata } from "next";
import { BursarDashboard } from "@/components/BursarDashboard";
import { portals } from "@/content/portal";

export const metadata: Metadata = { title: portals.bursar.title };

export default function BursarPortalPage() {
  return <BursarDashboard />;
}
