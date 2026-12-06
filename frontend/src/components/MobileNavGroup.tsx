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
    <li>
      <div className="flex items-stretch gap-1">
        <Link
          href={item.href}
          className={`block flex-1 rounded-md px-3 py-2 text-base font-semibold transition-colors ${
            active ? "text-accent-300" : "text-primary-50 hover:bg-primary-800 hover:text-ink-inverse"
          }`}
          aria-current={active ? "page" : undefined}
          onClick={onNavigate}
        >
          {item.label}
        </Link>
        <button
          type="button"
          className="flex w-11 shrink-0 items-center justify-center rounded-md text-primary-50 transition-colors hover:bg-primary-800 hover:text-ink-inverse"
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
        className="mb-1 ml-3 mt-1 border-l-2 border-primary-700 pl-3"
      >
        {item.topics.map((topic) => (
          <li key={topic.href}>
            <Link
              href={topic.href}
              className="block rounded-md px-3 py-2 text-sm font-semibold text-primary-100 transition-colors hover:bg-primary-800 hover:text-ink-inverse"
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
