import Link from "next/link";
import type { RefObject } from "react";
import { menuCopy, tabBar } from "@/content/navigation";
import { isActive } from "@/lib/isActive";
import { PortalIcon } from "./PortalIcon";

type MobileTabBarProps = {
  pathname: string;
  menuOpen: boolean;
  /** Id of the menu the last tab opens. */
  menuId: string;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleMenu: () => void;
  onNavigate: () => void;
};

const itemClass = "flex h-16 w-full flex-col items-center justify-center gap-1 text-xs font-bold";

/**
 * Phones only (below md): the site's main navigation, fixed to the bottom of the screen within
 * thumb reach. globals.css reserves its height at the end of the page (`data-tab-bar`).
 */
export function MobileTabBar({ pathname, menuOpen, menuId, menuButtonRef, onToggleMenu, onNavigate }: MobileTabBarProps) {
  return (
    <nav
      aria-label={menuCopy.tabBarLabel}
      data-tab-bar
      data-focus-inset
      className="fixed inset-x-0 bottom-0 z-10 border-t border-surface-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabBar.map((tab) => {
          // With the menu open, Menu is the current tab.
          const active = !menuOpen && isActive(pathname, tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={isActive(pathname, tab.href) ? "page" : undefined}
                onClick={onNavigate}
                className={`${itemClass} ${active ? "text-primary-900" : "text-ink-muted"}`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full ${
                    tab.featured ? "bg-accent-400 text-primary-950" : active ? "bg-primary-100" : ""
                  }`}
                >
                  <PortalIcon name={tab.icon} className="h-5 w-5" />
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={onToggleMenu}
            className={`${itemClass} ${menuOpen ? "text-primary-900" : "text-ink-muted"}`}
          >
            <span className={`flex h-7 w-12 items-center justify-center rounded-full ${menuOpen ? "bg-primary-100" : ""}`}>
              <PortalIcon name={menuOpen ? "close" : "menu"} className="h-5 w-5" />
            </span>
            {menuCopy.tabMenu}
          </button>
        </li>
      </ul>
    </nav>
  );
}
