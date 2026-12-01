import Link from "next/link";
import type { ReactNode } from "react";

/** A titled panel in a portal home page's "Today at a glance" section, with an optional "see more" link. */
export function DashboardCard({
  id,
  title,
  href,
  linkLabel,
  className = "",
  children,
}: {
  id: string;
  title: string;
  href?: string;
  linkLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`flex flex-col rounded-2xl border border-surface-border bg-surface-muted p-5 sm:p-6 ${className}`}>
      <h3 id={id} className="text-xl font-bold">{title}</h3>
      <div className="mt-4 flex-1">{children}</div>
      {href && linkLabel && (
        <Link href={href} className="mt-5 self-start font-bold text-primary-700 hover:underline">
          {linkLabel} <span aria-hidden="true">→</span>
        </Link>
      )}
    </section>
  );
}
