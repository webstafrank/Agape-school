"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { PortalIcon, type PortalIconName } from "./PortalIcon";

type Tone = "featured" | "primary" | "accent";

const TONES: Record<Tone, { card: string; icon: string; title: string; text: string; chip: string }> = {
  featured: {
    card: "border-primary-800 bg-primary-800",
    icon: "bg-accent-300 text-primary-950",
    title: "text-ink-inverse",
    text: "text-primary-100",
    chip: "bg-accent-300 text-primary-950",
  },
  primary: {
    card: "border-surface-border bg-surface",
    icon: "bg-primary-100 text-primary-800",
    title: "text-primary-900",
    text: "text-ink-muted",
    chip: "bg-primary-50 text-primary-900 ring-1 ring-primary-200",
  },
  accent: {
    card: "border-surface-border bg-surface",
    icon: "bg-accent-100 text-accent-800",
    title: "text-primary-900",
    text: "text-ink-muted",
    chip: "bg-accent-50 text-accent-900 ring-1 ring-accent-200",
  },
};

/**
 * One big tappable card on a portal home page: icon, label, one-line
 * description, and a live status hint. The whole card follows the label's link;
 * `children` (e.g. shortcut links) sit above it and stay clickable on their own.
 */
export function ActionTile({
  href,
  icon,
  label,
  description,
  hint,
  tone = "primary",
  className = "",
  children,
}: {
  href: string;
  icon: PortalIconName;
  label: string;
  description: string;
  /** Live status line. Optional: a home page whose figures sit in "Today at a glance" leaves it out. */
  hint?: string;
  tone?: Tone;
  className?: string;
  children?: ReactNode;
}) {
  const t = TONES[tone];
  const id = useId();
  // Keep the arrow glued to the last word so it never wraps onto a line of its own.
  const cut = label.lastIndexOf(" ");
  const [head, tail] = cut < 0 ? ["", label] : [label.slice(0, cut + 1), label.slice(cut + 1)];
  return (
    <li
      className={`group relative flex flex-wrap gap-4 rounded-3xl border p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md has-[a:focus-visible]:ring-4 has-[a:focus-visible]:ring-accent-300 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:flex-col sm:p-6 ${t.card} ${className}`}
    >
      <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl sm:h-14 sm:w-14 ${t.icon}`}>
        <PortalIcon name={icon} className="h-7 w-7" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className={`text-lg font-bold sm:text-xl ${t.title}`}>
          <Link
            href={href}
            aria-describedby={hint ? `${id}-desc ${id}-hint` : `${id}-desc`}
            className="after:absolute after:inset-0 after:rounded-3xl"
          >
            {head}
            <span className="whitespace-nowrap">
              {tail}
              <PortalIcon
                name="arrow"
                className="ml-1.5 inline h-5 w-5 align-[-0.2em] transition-transform group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              />
            </span>
          </Link>
        </h3>
        <p id={`${id}-desc`} className={`mt-1 ${t.text}`}>{description}</p>
        {hint && (
          <p className="mt-3">
            {/* A tag, not a pill: rounded-lg wraps cleanly onto a second line where a full pill turns into a blob. */}
            <span id={`${id}-hint`} className={`inline-block rounded-lg px-3 py-1 text-sm font-bold leading-snug ${t.chip}`}>{hint}</span>
          </p>
        )}
      </div>
      {/* Full tile width, not the indented text column beside the icon: on phones the tile is a
          row, and chips squeezed into that column stacked one per line. */}
      {children && <div className="w-full">{children}</div>}
    </li>
  );
}
