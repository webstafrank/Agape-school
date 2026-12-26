"use client";

import { portalLink, portalLinkSignedIn } from "@/content/site";
import { useSignedIn } from "@/lib/useSignedIn";

/**
 * "Portal login", or "My portal" for a visitor who is already signed in (header and footer).
 *
 * A plain <a>, not <Link>: entering the portal must be a full page load. An in-app navigation
 * keeps the public page's Content-Security-Policy; a load gets the portal's stricter one (lib/csp.ts).
 */
export function PortalEntryLink({ className, onClick }: { className: string; onClick?: () => void }) {
  const link = useSignedIn() ? portalLinkSignedIn : portalLink;
  return (
    <a href={link.href} className={className} onClick={onClick}>
      {link.label}
    </a>
  );
}
