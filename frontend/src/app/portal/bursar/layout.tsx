import type { ReactNode } from "react";
import { PortalShell } from "@/components/PortalShell";

// The shell (sign-in gate + sidebar) lives in the layout so it stays put while
// moving between bursar pages.
export default function BursarPortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell role="bursar">{children}</PortalShell>;
}
