import type { ReactNode } from "react";
import { PortalShell } from "@/components/PortalShell";

// The shell (sign-in gate + sidebar) lives in the layout so it stays put while
// moving between admin pages, as in the other portals.
export default function AdminPortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell role="admin">{children}</PortalShell>;
}
