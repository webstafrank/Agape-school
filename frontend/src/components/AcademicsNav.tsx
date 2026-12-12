import Link from "next/link";
import { academicSections } from "@/content/academics";
import { containerClass } from "@/lib/styles";

/** Tabs linking the Academics overview and each section's page. */
export function AcademicsNav({ current }: { current?: string }) {
  const links = [
    { href: "/academics", label: "Overview", key: undefined as string | undefined },
    ...academicSections.map((s) => ({ href: `/academics/${s.slug}`, label: s.name, key: s.slug as string | undefined })),
  ];

  return (
    <nav aria-label="Academics sections" className="border-b border-surface-border bg-surface">
      {/* Four tabs don't fit one row on a phone, and a scrolling strip hid the last one (even when
          it was the current page). Below sm they sit 2x2, so every tab is always in view. */}
      <ul className={`${containerClass} grid grid-cols-2 gap-x-1 sm:flex sm:gap-1`}>
        {links.map((link) => {
          const active = link.key === current;
          return (
            <li key={link.href} className="sm:shrink-0">
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`block border-b-4 px-3 py-3 text-center text-sm font-bold transition-colors sm:px-4 sm:py-4 sm:text-left ${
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
