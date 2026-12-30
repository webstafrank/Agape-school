"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { menuCopy, type MenuItem } from "@/content/navigation";
import type { NavLink } from "@/content/site";

/**
 * Hover intent (the classic "hoverIntent" technique): while the mouse is over
 * an item, check its position every HOVER_INTENT_MS and open only once it has
 * moved less than HOVER_INTENT_PX since the last check, i.e. the user has
 * slowed down on the item. A pointer sweeping across the bar on its way
 * somewhere else never opens anything, however slowly the bar is crossed.
 */
export const HOVER_INTENT_MS = 80;
export const HOVER_INTENT_PX = 7;
/** Grace period so the pointer can cross the gap between the item and its menu. */
export const HOVER_CLOSE_MS = 180;
/** Keep a menu this far from the window edge; flip it to right-aligned if it would cross. */
const EDGE_MARGIN_PX = 8;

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
 * - Mouse: resting on the item opens it (hover intent, above); leaving closes
 *   it after a short grace period, unless a click pinned it open. Pressing the
 *   label to go to the page does not also pop its menu open.
 * - Click / Enter / Space on the button toggles it; touch and pen use this,
 *   since they have no hover.
 * - Keyboard: ArrowDown on the label or button opens it and focuses the first
 *   topic; ArrowUp/ArrowDown/Home/End move between topics (wrapping); tabbing
 *   out closes it.
 * - Escape closes it from anywhere, even when it was opened by hover and focus
 *   is elsewhere (WCAG 1.4.13, dismissible); focus returns to the button if it
 *   was inside the menu.
 * - A press anywhere else closes it.
 *
 * The list stays in the DOM when closed: `inert` takes it out of the tab order
 * and accessibility tree the moment it closes, and `invisible` hides it once
 * the fade-out ends. Opening makes it
 * visible at once and fades/slides only opacity and position, so its links
 * are focusable immediately; closing fades out, then hides. Reduced motion:
 * no transitions at all.
 */
export function NavDropdown({ item, open, onOpenChange, active }: NavDropdownProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLLIElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pointer = useRef({ x: 0, y: 0 });
  /** Opened or confirmed by a click: hover-out should not close it. */
  const pinned = useRef(false);
  /** The label was pressed (navigating away): ignore hover until the pointer leaves. */
  const hoverSuppressed = useRef(false);
  const focusFirstOnOpen = useRef(false);
  /** Closing because a topic was chosen: focus follows that link, so don't pull it back. */
  const closingForTopic = useRef(false);
  // Latest callback in a ref, so document listeners are not re-added every render.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  const clearTimer = () => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  };

  useEffect(() => clearTimer, []);

  // Before paint: keep the menu inside the window. Left-aligned under its item
  // by default; right-aligned if that would run past the window's right edge.
  useLayoutEffect(() => {
    if (!open) return;
    const align = () => {
      const root = rootRef.current;
      const panel = panelRef.current;
      if (!root || !panel) return;
      const naturalRight = root.getBoundingClientRect().left + panel.offsetWidth;
      panel.dataset.align = naturalRight > document.documentElement.clientWidth - EDGE_MARGIN_PX ? "end" : "start";
    };
    align();
    window.addEventListener("resize", align);
    return () => window.removeEventListener("resize", align);
  }, [open]);

  // A layout effect, not useEffect: after a hover timer closes the menu, a passive
  // effect can run after paint, when the browser may already have dropped focus
  // from the inert link to <body>.
  useLayoutEffect(() => {
    if (open) return;
    pinned.current = false;
    // Closed some other way (mouse left, another menu opened) while keyboard
    // focus was on a topic: that link is now inert, so hand focus back to the
    // button instead of letting it fall to <body>.
    if (!closingForTopic.current && listRef.current?.contains(document.activeElement)) {
      buttonRef.current?.focus({ preventScroll: true });
    }
    closingForTopic.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (focusFirstOnOpen.current) {
      focusFirstOnOpen.current = false;
      topicLinks()[0]?.focus();
    }
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChangeRef.current(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const focusInside = rootRef.current?.contains(document.activeElement) ?? false;
      onOpenChangeRef.current(false);
      if (focusInside) {
        e.preventDefault();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function topicLinks() {
    return Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
  }

  /** Open once the pointer has slowed down on the item (see HOVER_INTENT_*). */
  function checkIntent(last: { x: number; y: number }) {
    timer.current = setTimeout(() => {
      const now = pointer.current;
      if (Math.hypot(now.x - last.x, now.y - last.y) < HOVER_INTENT_PX) {
        timer.current = undefined;
        onOpenChangeRef.current(true);
      } else {
        checkIntent({ ...now });
      }
    }, HOVER_INTENT_MS);
  }

  function onPointerEnter(e: PointerEvent) {
    if (e.pointerType !== "mouse" || hoverSuppressed.current) return;
    clearTimer();
    pointer.current = { x: e.clientX, y: e.clientY };
    if (!open) checkIntent({ ...pointer.current });
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerType === "mouse") pointer.current = { x: e.clientX, y: e.clientY };
  }

  function onPointerLeave(e: PointerEvent) {
    if (e.pointerType !== "mouse") return;
    hoverSuppressed.current = false;
    clearTimer();
    if (open && !pinned.current) timer.current = setTimeout(() => onOpenChange(false), HOVER_CLOSE_MS);
  }

  function onLabelPointerDown(e: PointerEvent) {
    clearTimer();
    // Only a mouse gets a matching pointerleave to lift this; a touch tap must not leave hover stuck off.
    if (e.pointerType === "mouse") hoverSuppressed.current = true;
    // Going to the page (or staying on it): its menu has done its job.
    if (open) onOpenChange(false);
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
    ? "text-accent-700"
    : "text-primary-900 group-hover/item:bg-primary-50 group-hover/item:text-primary-700";
  const topicsLabel = menuCopy.topicsLabel(item.label);

  return (
    <li
      ref={rootRef}
      className="relative"
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <div data-focus-inset className={`group/item flex items-center rounded-md transition-colors ${open ? "bg-primary-50" : ""}`}>
        <Link
          href={item.href}
          className={`whitespace-nowrap rounded-l-md py-2 pl-2.5 pr-1 text-sm font-semibold transition-colors ${itemClass}`}
          aria-current={active ? "page" : undefined}
          onPointerDown={onLabelPointerDown}
        >
          {item.label}
        </Link>
        <button
          ref={buttonRef}
          type="button"
          className={`rounded-r-md py-2 pl-0.5 pr-2 transition-colors ${itemClass}`}
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={topicsLabel}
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
        ref={panelRef}
        data-focus-inset
        data-state={open ? "open" : "closed"}
        // Closed means unreachable at once, even while it is still fading out.
        inert={!open}
        className={`absolute left-0 top-full z-50 pt-2 duration-150 ease-out motion-reduce:transition-none data-[align=end]:left-auto data-[align=end]:right-0 ${
          open
            ? "visible translate-y-0 opacity-100 transition-[opacity,transform]"
            : "invisible -translate-y-1 opacity-0 transition-[opacity,transform,visibility]"
        }`}
      >
        <ul
          ref={listRef}
          id={menuId}
          aria-label={topicsLabel}
          className="w-max min-w-56 max-w-xs overflow-hidden rounded-xl border border-surface-border bg-surface py-2 shadow-xl"
        >
          {item.topics.map((topic) => (
            <li key={topic.href}>
              <Link
                href={topic.href}
                className="block break-words px-4 py-2 text-sm font-semibold text-primary-900 transition-colors hover:bg-accent-100 hover:text-primary-950 focus-visible:bg-accent-100"
                onClick={() => {
                  closingForTopic.current = true;
                  onOpenChange(false);
                }}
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
