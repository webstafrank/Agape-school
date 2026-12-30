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
      {/* All four tabs share one row at every width: on phones the text is a little smaller and
          "Junior Secondary" may take two lines, so no tab is ever hidden off-screen. */}
      <ul className={`${containerClass} flex justify-between gap-x-1 sm:justify-start sm:gap-x-2`}>
        {links.map((link) => {
          const active = link.key === current;
          return (
            <li key={link.href} className="sm:shrink-0">
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 items-center border-b-4 px-1 text-center text-[0.8125rem] font-bold leading-tight transition-colors sm:px-4 sm:text-base ${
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
