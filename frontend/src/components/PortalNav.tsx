"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavLink } from "@/content/site";

/** Tabs between the pages of one portal. */
export function PortalNav({ links, label }: { links: NavLink[]; label: string }) {
  const pathname = usePathname() ?? "";
  // The longest link that is the page or a folder above it, so /portal/admin/finance/balances
  // marks "Finance", not "Overview" (/portal/admin is a prefix of every admin page).
  const current = links
    .filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`))
    .reduce<string | null>((best, l) => (best === null || l.href.length > best.length ? l.href : best), null);
  return (
    <nav aria-label={label} className="border-b border-surface-border bg-surface">
      <ul className="mx-auto flex max-w-content gap-1 overflow-x-auto px-4 sm:px-6">
        {links.map((link) => {
          const active = link.href === current;
          return (
            <li key={link.href} className="shrink-0">
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`block border-b-4 px-3 py-4 text-sm font-bold transition-colors sm:px-4 ${
                  active
                    ? "border-accent-400 text-primary-900"
                    : "border-transparent text-ink-muted hover:border-primary-200 hover:text-primary-800"
                }`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
