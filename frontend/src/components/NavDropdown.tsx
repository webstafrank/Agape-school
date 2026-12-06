"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import type { MenuItem } from "@/content/navigation";
import type { NavLink } from "@/content/site";

/** Hover intent: a pointer passing over an item on its way elsewhere should not flash its menu open. */
export const HOVER_OPEN_MS = 90;
/** Grace period so the pointer can cross the gap between the item and its menu. */
export const HOVER_CLOSE_MS = 180;

type NavDropdownProps = {
  item: MenuItem & { topics: NavLink[] };
  open: boolean;
  /** true opens this menu (and the header closes any other); false closes it. */
  onOpenChange: (open: boolean) => void;
  active: boolean;
};

/**
 * One desktop menu item with a dropdown of the page's topics, following the
 * WAI-ARIA "disclosure navigation menu" pattern: the label stays a normal
 * link to the page, and a separate button shows or hides the topic list.
 *
 * - Mouse: hovering opens it (after a short intent delay); leaving closes it
 *   unless it was opened, or pinned, with a click.
 * - Click / Enter / Space on the button toggles it; touch and pen use this
 *   too, since they have no hover.
 * - Keyboard: ArrowDown on the label or button opens it and focuses the first
 *   topic; ArrowUp/ArrowDown/Home/End move between topics; Escape closes it
 *   and returns focus to the button; tabbing out closes it.
 * - A click anywhere else closes it.
 *
 * The list stays in the DOM when closed (hidden with `invisible`, which also
 * removes it from the tab order and accessibility tree), so its show/hide is
 * a CSS transition with a reduced-motion variant that simply switches.
 */
export function NavDropdown({ item, open, onOpenChange, active }: NavDropdownProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLLIElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Opened or confirmed by a click: hover-out should not close it. */
  const pinned = useRef(false);
  const focusFirstOnOpen = useRef(false);
  // Latest callback in a ref, so the outside-press listener is not re-added every render.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  const clearTimer = () => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  };

  useEffect(() => clearTimer, []);

  useEffect(() => {
    if (!open) {
      pinned.current = false;
      return;
    }
    if (focusFirstOnOpen.current) {
      focusFirstOnOpen.current = false;
      topicLinks()[0]?.focus();
    }
    // A press anywhere outside this item closes it.
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChangeRef.current(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function topicLinks() {
    return Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
  }

  function onPointerEnter(e: PointerEvent) {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    if (!open) timer.current = setTimeout(() => onOpenChange(true), HOVER_OPEN_MS);
  }

  function onPointerLeave(e: PointerEvent) {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    if (open && !pinned.current) timer.current = setTimeout(() => onOpenChange(false), HOVER_CLOSE_MS);
  }

  function onButtonClick() {
    clearTimer();
    if (!open) {
      pinned.current = true;
      onOpenChange(true);
    } else if (!pinned.current) {
      // Already showing from hover: the click means "keep it open".
      pinned.current = true;
    } else {
      onOpenChange(false);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      onOpenChange(false);
      buttonRef.current?.focus();
      return;
    }
    const links = topicLinks();
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    const inList = index !== -1;

    if (e.key === "ArrowDown" && !inList) {
      e.preventDefault();
      clearTimer();
      if (open) {
        links[0]?.focus();
      } else {
        pinned.current = true;
        focusFirstOnOpen.current = true;
        onOpenChange(true);
      }
      return;
    }
    if (!inList) return;
    const last = links.length - 1;
    const next =
      e.key === "ArrowDown" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowUp" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next !== null) {
      e.preventDefault();
      links[next]?.focus();
    }
  }

  function onBlur(e: FocusEvent) {
    // Focus moved somewhere outside this item (e.g. Tab past the last topic).
    if (open && !rootRef.current?.contains(e.relatedTarget as Node | null)) onOpenChange(false);
  }

  const itemClass = active
    ? "text-accent-300"
    : "text-primary-50 group-hover/item:bg-primary-800 group-hover/item:text-ink-inverse";

  return (
    <li
      ref={rootRef}
      className="relative"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <div className={`group/item flex items-center rounded-md transition-colors ${open ? "bg-primary-800" : ""}`}>
        <Link
          href={item.href}
          className={`whitespace-nowrap rounded-l-md py-2 pl-3 pr-1 text-sm font-semibold transition-colors ${itemClass}`}
          aria-current={active ? "page" : undefined}
        >
          {item.label}
        </Link>
        <button
          ref={buttonRef}
          type="button"
          className={`rounded-r-md py-2 pl-0.5 pr-2 transition-colors ${itemClass}`}
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={`${item.label} topics`}
          onClick={onButtonClick}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            fill="currentColor"
          >
            <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" />
          </svg>
        </button>
      </div>

      {/* pt-2 is a transparent bridge: the pointer crosses it without leaving the item. */}
      <div
        className={`absolute left-0 top-full z-50 pt-2 transition-[opacity,transform,visibility] duration-150 ease-out motion-reduce:transition-none ${
          open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0"
        }`}
        data-state={open ? "open" : "closed"}
      >
        <ul
          ref={listRef}
          id={menuId}
          aria-label={`${item.label} topics`}
          className="min-w-56 overflow-hidden rounded-xl border border-surface-border bg-surface py-2 shadow-xl"
        >
          {item.topics.map((topic) => (
            <li key={topic.href}>
              <Link
                href={topic.href}
                className="block whitespace-nowrap px-4 py-2 text-sm font-semibold text-primary-900 transition-colors hover:bg-accent-100 hover:text-primary-950 focus-visible:bg-accent-100"
                onClick={() => onOpenChange(false)}
              >
                {topic.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
