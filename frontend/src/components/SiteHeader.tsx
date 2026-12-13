"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { siteMenu } from "@/content/navigation";
import { site } from "@/content/site";
import { edgeContainerClass } from "@/lib/styles";
import { MobileNavGroup } from "./MobileNavGroup";
import { NavDropdown } from "./NavDropdown";
import { PortalEntryLink } from "./PortalEntryLink";

/** Past this many pixels of scroll, the header over the home hero turns solid. */
export const SOLID_AFTER_PX = 8;

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}
const scrolledPast = () => window.scrollY > SOLID_AFTER_PX;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SiteHeader() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  /** href of the desktop item whose topic menu is showing; only one at a time. */
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Server render and first paint: not scrolled, so the home header starts transparent.
  const scrolled = useSyncExternalStore(subscribeScroll, scrolledPast, () => false);
  // Over the home hero (which starts under the header), until the visitor scrolls or opens the menu.
  const overlay = pathname === "/" && !scrolled && !open;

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
    `whitespace-nowrap rounded-md px-2.5 py-2 ${size} font-semibold transition-colors ${
      isActive(pathname, href)
        ? "text-accent-300"
        : "text-primary-50 hover:bg-primary-800 hover:text-ink-inverse"
    }`;

  return (
    <header data-overlay={overlay ? "" : undefined} className="sticky top-0 z-40 text-ink-inverse print:hidden">
      {/* Two background layers crossfade (opacity only), so the switch is smooth:
          a scrim over the hero that keeps the links readable on any video frame. It is 8rem
          tall and fades to nothing past the bar, so it leaves no edge on the hero
          (80% at the top, 60% at the links' mid-height; with the hero's lightest tint, 35%, that is
          74% primary-950 behind every link: 7:1+ for the link text on a white frame), and the solid bar. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-primary-950/80 to-transparent transition-opacity duration-300 motion-reduce:transition-none ${overlay ? "opacity-100" : "opacity-0"}`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-0 -z-10 bg-primary-900 shadow-md transition-opacity duration-300 motion-reduce:transition-none ${overlay ? "opacity-0" : "opacity-100"}`}
      />
      <div className={`${edgeContainerClass} flex h-16 items-center justify-between gap-4`}>
        {/* The crest is green on white, so it sits on a white badge: on the navy bar (and over the hero
            video) its own white background then reads as a deliberate tile, not a pasted rectangle.
            The alt text is the school name, so the link's accessible name is unchanged.
            Below lg the home hero shows the crest large right under the bar, so while the bar sits over
            the hero this small copy is hidden (invisible: out of the tab order too); it fades back in
            once the visitor scrolls or opens the menu. From lg the hero crest is far right, no clash. */}
        <Link
          href="/"
          data-header-crest
          className={`shrink-0 rounded-lg bg-surface p-1 shadow-sm transition-[opacity,visibility] duration-300 motion-reduce:transition-none ${overlay ? "max-lg:invisible max-lg:opacity-0" : ""}`}
          onClick={() => setOpen(false)}
        >
          <Image
            src={site.logo.src}
            alt={site.name}
            width={site.logo.width}
            height={site.logo.height}
            unoptimized
            loading="eager"
            className="h-12 w-auto"
          />
        </Link>

        {/* The bar spans the full screen width (owner decision): the name at the left gutter, the links and
            portal button at the right. Below xl the links don't fit, so narrower screens get the menu button. */}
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
            <li className="ml-1.5">
              <PortalEntryLink className="whitespace-nowrap rounded-full bg-accent-400 px-4 py-2 text-sm font-bold text-primary-950 transition-colors hover:bg-accent-300" />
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
          <ul className={`${edgeContainerClass} flex flex-col gap-1 py-3`}>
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
              <PortalEntryLink
                className="block rounded-full bg-accent-400 px-4 py-2 text-center text-base font-bold text-primary-950 hover:bg-accent-300"
                onClick={() => setOpen(false)}
              />
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
