"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { menuCopy, siteMenu } from "@/content/navigation";
import { site } from "@/content/site";
import { mailHref, telHref } from "@/lib/contactLinks";
import { isActive } from "@/lib/isActive";
import { containerClass, ctaOutline, ctaPrimary } from "@/lib/styles";
import { MobileNavGroup } from "./MobileNavGroup";
import { MobileTabBar } from "./MobileTabBar";
import { NavDropdown } from "./NavDropdown";
import { PortalEntryLink } from "./PortalEntryLink";
import { PortalIcon } from "./PortalIcon";

const MENU_ID = "mobile-nav";

/**
 * The site's navigation, in three layouts:
 * - xl and up: one bar with every page and its topic menu;
 * - md to xl: the bar with a menu button;
 * - phones: a slim bar with the school's name, and a tab bar at the bottom (MobileTabBar) whose
 *   Menu tab opens the full menu. Portal pages have their own menu, so there phones get the menu
 *   button in the bar instead of the tabs.
 */
export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  /** href of the desktop item whose topic menu is showing; only one at a time. */
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const tabMenuRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  /** The button that opened the menu; Escape gives focus back to it. */
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const tabs = !isActive(pathname, "/portal");

  // Arriving on a new page closes whatever menu led there.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpenMenu(null);
    setOpen(false);
  }

  const toggle = (opener: HTMLButtonElement | null) => {
    openerRef.current = opener;
    setOpen((v) => !v);
  };
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    // The menu covers the page: move focus into it, and hold the page still behind it.
    menuRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The page behind can't be seen, so it can't be tabbed into either.
    const behind = document.querySelectorAll("main, footer");
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        openerRef.current?.focus();
      }
    };
    // Widened (or rotated) past xl, the menu is hidden by CSS: close it so the page can scroll.
    const wide = window.matchMedia?.("(min-width: 80rem)");
    const onWide = () => wide?.matches && setOpen(false);
    document.addEventListener("keydown", onKey);
    wide?.addEventListener?.("change", onWide);
    return () => {
      document.body.style.overflow = overflow;
      behind.forEach((el) => el.removeAttribute("inert"));
      document.removeEventListener("keydown", onKey);
      wide?.removeEventListener?.("change", onWide);
    };
  }, [open]);

  const current = (href: string) => (isActive(pathname, href) ? ("page" as const) : undefined);

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-surface print:hidden">
      <div className={`${containerClass} flex h-16 items-center justify-between gap-4 lg:h-20`}>
        <Link href="/" className="flex shrink-0 items-center gap-3 rounded-lg" onClick={close}>
          {/* Decorative: the name is written beside it. */}
          <Image
            src={site.logo.src}
            alt=""
            width={site.logo.width}
            height={site.logo.height}
            unoptimized
            loading="eager"
            className="h-11 w-auto lg:h-14"
          />
          <span className="font-display leading-tight text-primary-900">
            <span className="block text-lg font-extrabold">{site.wordmark[0]}</span>{" "}
            <span className="block text-sm font-semibold">{site.wordmark[1]}</span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center gap-0.5">
            {siteMenu.map((item) =>
              item.topics ? (
                <NavDropdown
                  key={item.href}
                  item={{ ...item, topics: item.topics }}
                  active={isActive(pathname, item.href)}
                  open={openMenu === item.href}
                  onOpenChange={(show) =>
                    setOpenMenu((now) => (show ? item.href : now === item.href ? null : now))
                  }
                />
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-semibold transition-colors ${
                      current(item.href) ? "text-accent-700" : "text-primary-900 hover:bg-primary-50 hover:text-primary-700"
                    }`}
                    aria-current={current(item.href)}
                  >
                    {item.label}
                  </Link>
                </li>
              ),
            )}
            <li className="ml-3">
              <PortalEntryLink className="whitespace-nowrap rounded-full bg-primary-800 px-5 py-2.5 text-sm font-bold text-ink-inverse transition-colors hover:bg-primary-700" />
            </li>
          </ul>
        </nav>

        <div className="flex items-center gap-1 xl:hidden">
          {/* On phones with tabs, parents and staff still reach the portal in one tap. Below 360px it
              doesn't fit beside the name; there it is in the Menu tab only. */}
          {tabs && (
            <PortalEntryLink className="hidden min-h-11 items-center whitespace-nowrap rounded-full px-3 text-sm min-[22.5rem]:inline-flex font-bold text-primary-800 hover:bg-primary-50" />
          )}
          <button
            ref={toggleRef}
            type="button"
            className={`${tabs ? "hidden md:inline-flex" : "inline-flex"} h-11 w-11 items-center justify-center rounded-full text-primary-900 hover:bg-primary-50`}
            aria-expanded={open}
            aria-controls={MENU_ID}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => toggle(toggleRef.current)}
          >
            <PortalIcon name={open ? "close" : "menu"} />
          </button>
        </div>
      </div>

      {open && (
        <nav
          ref={menuRef}
          id={MENU_ID}
          aria-label="Mobile"
          tabIndex={-1}
          // Full screen under the bar; the bottom padding keeps the last row above the tab bar.
          className="fixed inset-x-0 bottom-0 top-16 overflow-y-auto overscroll-contain bg-surface pb-24 outline-none lg:top-20 xl:hidden"
        >
          <div className={containerClass}>
            <ul>
              {siteMenu.map((item) =>
                item.topics ? (
                  <MobileNavGroup
                    key={item.href}
                    item={{ ...item, topics: item.topics }}
                    active={isActive(pathname, item.href)}
                    onNavigate={close}
                  />
                ) : (
                  <li key={item.href} className="border-b border-surface-border">
                    <Link
                      href={item.href}
                      className={`flex min-h-14 items-center font-display text-xl font-bold ${current(item.href) ? "text-accent-700" : "text-primary-900"}`}
                      aria-current={current(item.href)}
                      onClick={close}
                    >
                      {item.label}
                    </Link>
                  </li>
                ),
              )}
            </ul>
            <PortalEntryLink className={`${ctaPrimary} mt-6 w-full`} onClick={close} />
            <p className="mt-8 font-bold text-primary-900">{menuCopy.talkToUs}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <a href={telHref} className={ctaOutline}>
                {menuCopy.call}
              </a>
              <a href={mailHref} className={ctaOutline}>
                {menuCopy.email}
              </a>
            </div>
          </div>
        </nav>
      )}

      {tabs && (
        <MobileTabBar
          pathname={pathname}
          menuOpen={open}
          menuId={MENU_ID}
          menuButtonRef={tabMenuRef}
          onToggleMenu={() => toggle(tabMenuRef.current)}
          onNavigate={close}
        />
      )}
    </header>
  );
}
