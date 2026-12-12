"use client";

import Link from "next/link";
import { portalLink, portalLinkSignedIn } from "@/content/site";
import { useSignedIn } from "@/lib/useSignedIn";

/** "Portal login", or "My portal" for a visitor who is already signed in (header and footer). */
export function PortalEntryLink({ className, onClick }: { className: string; onClick?: () => void }) {
  const link = useSignedIn() ? portalLinkSignedIn : portalLink;
  return (
    <Link href={link.href} className={className} onClick={onClick}>
      {link.label}
    </Link>
  );
}
