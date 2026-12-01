import type { ReactNode } from "react";
import { PortalShell } from "@/components/PortalShell";

// The shell (sign-in gate + sidebar) lives in the layout so it stays put while
// moving between staff pages.
export default function StaffPortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell role="staff">{children}</PortalShell>;
}
