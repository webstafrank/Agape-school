"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { menuCopy, type MenuItem } from "@/content/navigation";
import type { NavLink } from "@/content/site";

type MobileNavGroupProps = {
  item: MenuItem & { topics: NavLink[] };
  active: boolean;
  /** Called when any link is followed, so the mobile menu can close. */
  onNavigate: () => void;
};

/**
 * A mobile menu item with an expandable list of the page's topics. The label
 * is still a link to the page; the chevron button beside it expands the
 * topics. The section you are on starts expanded.
 */
export function MobileNavGroup({ item, active, onNavigate }: MobileNavGroupProps) {
  const [expanded, setExpanded] = useState(active);
  const listId = useId();
  const topicsLabel = menuCopy.topicsLabel(item.label);

  return (
    <li className="border-b border-surface-border">
      <div className="flex items-stretch gap-1">
        <Link
          href={item.href}
          className={`flex min-h-14 flex-1 items-center font-display text-xl font-bold ${active ? "text-accent-700" : "text-primary-900"}`}
          aria-current={active ? "page" : undefined}
          onClick={onNavigate}
        >
          {item.label}
        </Link>
        <button
          type="button"
          className="flex w-14 shrink-0 items-center justify-center text-primary-700"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-label={topicsLabel}
          onClick={() => setExpanded((v) => !v)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className={`h-5 w-5 transition-transform duration-150 motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
            fill="currentColor"
          >
            <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" />
          </svg>
        </button>
      </div>
      <ul
        id={listId}
        hidden={!expanded}
        aria-label={topicsLabel}
        className="pb-3"
      >
        {item.topics.map((topic) => (
          <li key={topic.href}>
            <Link
              href={topic.href}
              className="flex min-h-11 items-center pl-4 font-semibold text-ink-muted hover:text-primary-800"
              onClick={onNavigate}
            >
              {topic.label}
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
