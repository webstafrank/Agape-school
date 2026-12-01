import type { ReactNode } from "react";
import { PortalShell } from "@/components/PortalShell";

// The shell (sign-in gate + sidebar) lives in the layout so it stays put while
// moving between student pages.
export default function StudentPortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell role="student">{children}</PortalShell>;
}
