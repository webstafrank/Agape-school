import { PORTAL_ICON_PATHS, type PortalIconName } from "@/lib/portalIcons";

export type { PortalIconName };

/** Simple line icons for the portal (decorative: the text next to them carries the meaning). */
export function PortalIcon({ name, className = "h-6 w-6" }: { name: PortalIconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PORTAL_ICON_PATHS[name]} />
    </svg>
  );
}
