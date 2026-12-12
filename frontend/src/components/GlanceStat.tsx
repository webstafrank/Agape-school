import Link from "next/link";

/**
 * One headline figure in a portal home page's "Today at a glance": label, value, a line of
 * context, and the whole card links to the page behind the number.
 */
export function GlanceStat({ label, value, hint, href }: { label: string; value: string; hint?: string; href: string }) {
  return (
    <Link
      href={href}
      className="group flex h-full flex-col rounded-2xl border border-surface-border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary-200 hover:shadow-md focus-visible:ring-4 focus-visible:ring-accent-300 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-6"
    >
      <span className="text-sm font-bold text-ink-muted">{label}</span>
      <span className="mt-1 break-words text-2xl font-bold tabular-nums text-primary-900 sm:text-3xl">{value}</span>
      {hint && <span className="mt-1 text-sm text-ink-muted">{hint}</span>}
    </Link>
  );
}
