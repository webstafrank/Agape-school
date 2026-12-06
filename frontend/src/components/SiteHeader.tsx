"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { siteMenu } from "@/content/navigation";
import { portalLink, site } from "@/content/site";
import { MobileNavGroup } from "./MobileNavGroup";
import { NavDropdown } from "./NavDropdown";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  /** href of the desktop item whose topic menu is showing; only one at a time. */
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Arriving on a new page closes whatever menu led there.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpenMenu(null);
    setOpen(false);
  }

  // Escape closes the mobile menu and returns focus to its button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // One text size per link: mixing text-sm and text-base lets CSS order pick, not the markup.
  const linkClass = (href: string, size: "text-sm" | "text-base" = "text-sm") =>
    `whitespace-nowrap rounded-md px-3 py-2 ${size} font-semibold transition-colors ${
      isActive(pathname, href)
        ? "text-accent-300"
        : "text-primary-50 hover:bg-primary-800 hover:text-ink-inverse"
    }`;

  return (
    <header className="sticky top-0 z-40 bg-primary-900 text-ink-inverse shadow-md print:hidden">
      <div className="mx-auto flex max-w-content items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="font-display text-lg font-bold leading-tight text-ink-inverse sm:text-xl xl:whitespace-nowrap"
          onClick={() => setOpen(false)}
        >
          {site.name}
        </Link>

        {/* The full bar needs ~1100px (seven items, six topic buttons); narrower screens get the menu button. */}
        <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center gap-1">
            {siteMenu.map((item) =>
              item.topics ? (
                <NavDropdown
                  key={item.href}
                  item={{ ...item, topics: item.topics }}
                  active={isActive(pathname, item.href)}
                  open={openMenu === item.href}
                  onOpenChange={(show) =>
                    setOpenMenu((current) => (show ? item.href : current === item.href ? null : current))
                  }
                />
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={linkClass(item.href)}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              ),
            )}
            <li className="ml-2">
              <Link
                href={portalLink.href}
                className="whitespace-nowrap rounded-full bg-accent-400 px-4 py-2 text-sm font-bold text-primary-950 transition-colors hover:bg-accent-300"
              >
                {portalLink.label}
              </Link>
            </li>
          </ul>
        </nav>

        <button
          ref={toggleRef}
          type="button"
          className="inline-flex items-center justify-center rounded-md p-2 text-ink-inverse hover:bg-primary-800 xl:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {open && (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          // Room for every expanded group on a short phone screen: the menu scrolls, the page doesn't.
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-primary-800 xl:hidden"
        >
          <ul className="mx-auto flex max-w-content flex-col gap-1 px-4 py-3 sm:px-6">
            {siteMenu.map((item) =>
              item.topics ? (
                <MobileNavGroup
                  key={item.href}
                  item={{ ...item, topics: item.topics }}
                  active={isActive(pathname, item.href)}
                  onNavigate={() => setOpen(false)}
                />
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`block ${linkClass(item.href, "text-base")}`}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {item.label}
                  </Link>
                </li>
              ),
            )}
            <li className="pt-2">
              <Link
                href={portalLink.href}
                className="block rounded-full bg-accent-400 px-4 py-2 text-center text-base font-bold text-primary-950 hover:bg-accent-300"
                onClick={() => setOpen(false)}
              >
                {portalLink.label}
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
