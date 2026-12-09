"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { portalLayout as copy, portalShell, type PortalRole } from "@/content/portal";
import type { User } from "@/lib/api";
import { InitialsBadge } from "./InitialsBadge";
import { PortalIcon } from "./PortalIcon";
import { PortalProfileProvider, useSchoolProfile } from "./PortalProfile";

/**
 * "Grade 5 Blue" for a student, "Class teacher, Grade 5 Blue" for a class teacher,
 * "Bursar" for the bursar; the role until the profile loads.
 */
function RoleLine({ role }: { role: PortalRole }) {
  const profile = useSchoolProfile();
  if (role === "bursar" || role === "admin" || profile.status !== "ready") return <>{copy.roleLine[role]}</>;
  const p = profile.data;
  if (role === "student") return <>{p.school_class ? p.school_class.name : copy.noClassShort}</>;
  const lead = p.class_teacher_of?.[0];
  return <>{lead ? copy.classTeacherOf(lead.name) : copy.roleLine.staff}</>;
}

/**
 * The sidebar link for `pathname`: an exact match, else the deepest link the page sits under
 * (/portal/bursar/invoices/12 → Invoices; /portal/bursar/invoices/generate is its own link and
 * wins over Invoices). A portal's home link only matches itself. Null when nothing fits.
 */
export function activeLink(hrefs: readonly string[], pathname: string): string | null {
  const homes = new Set(hrefs.filter((h) => h.split("/").length <= 3)); // "/portal/<role>"
  let best: string | null = null;
  for (const href of hrefs) {
    const under = pathname === href || (!homes.has(href) && pathname.startsWith(`${href}/`));
    if (under && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

function Frame({ user, onLogout, children }: { user: User; onLogout: () => void; children: ReactNode }) {
  const role = user.role as PortalRole;
  const pathname = usePathname() ?? "";
  const current = activeLink(
    copy.groups[role].flatMap((g) => g.links.map((l) => l.href)),
    pathname,
  );
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
  const ids = useId();
  const panelId = `${ids}-menu`;
  const buttonRef = useRef<HTMLButtonElement>(null);

  // The menu is open only for the page it was opened on, so any route change closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const close = useCallback((refocus: boolean) => {
    setOpenOn(null);
    if (refocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  return (
    <div className="flex w-full flex-1 flex-col lg:flex-row">
      {/* Small screens: who is signed in, and the button that opens the menu. */}
      <div className="flex items-center justify-between gap-3 border-b border-surface-border bg-surface-muted px-4 py-3 sm:px-6 lg:hidden print:hidden">
        <p className="flex min-w-0 items-center gap-3">
          <InitialsBadge name={name} size="sm" />
          <span className="truncate font-bold text-primary-900">{user.first_name || user.username}</span>
        </p>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => (open ? close(false) : setOpenOn(pathname))}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-primary-300 bg-surface px-4 py-2 text-sm font-bold text-primary-800 hover:bg-primary-50"
        >
          <PortalIcon name={open ? "close" : "menu"} className="h-5 w-5" />
          {copy.menu}
        </button>
      </div>

      {/* The sidebar on large screens; the opened menu on small ones. */}
      <div
        id={panelId}
        className={`${open ? "block" : "hidden"} border-b border-surface-border bg-surface-muted lg:block lg:w-72 lg:shrink-0 lg:border-b-0 lg:border-r print:hidden`}
      >
        <div className="px-4 py-5 sm:px-6 lg:sticky lg:top-12 lg:px-5 lg:py-8">
          <div className="flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-sm">
            <InitialsBadge name={name} />
            <div className="min-w-0">
              <p className="truncate font-display font-bold text-primary-900">{name}</p>
              <p className="text-sm text-ink-muted">
                {copy.idLabel[role]} <span className="whitespace-nowrap font-semibold text-ink">{user.username}</span>
              </p>
              <p className="text-sm font-semibold text-accent-700">
                <RoleLine role={role} />
              </p>
            </div>
          </div>

          <nav aria-label={copy.navLabel[role]} className="mt-6">
            {copy.groups[role].map((group, i) => (
              <div key={group.heading} className="mt-5 first:mt-0">
                <p id={`${ids}-group-${i}`} className="px-3 text-xs font-bold uppercase tracking-widest text-ink-muted">
                  {group.heading}
                </p>
                <ul aria-labelledby={`${ids}-group-${i}`} className="mt-2 space-y-1">
                  {group.links.map((link) => {
                    const active = current === link.href;
                    return (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          aria-current={active ? "page" : undefined}
                          onClick={() => close(false)}
                          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 font-bold transition-colors ${
                            active
                              ? "bg-primary-800 text-ink-inverse shadow-sm"
                              : "text-primary-900 hover:bg-surface hover:text-primary-700"
                          }`}
                        >
                          <PortalIcon
                            name={link.icon}
                            className={`h-5 w-5 ${active ? "text-accent-300" : "text-primary-500"}`}
                          />
                          {link.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <button
            type="button"
            onClick={onLogout}
            className="mt-6 flex w-full items-center gap-3 rounded-xl border border-primary-200 bg-surface px-3 py-2.5 font-bold text-primary-800 hover:bg-primary-50"
          >
            <PortalIcon name="logout" className="h-5 w-5" />
            {portalShell.logout}
          </button>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10 print:max-w-none print:p-0">{children}</div>
      </div>
    </div>
  );
}

/**
 * Layout for every portal (student, staff, bursar, admin): a sidebar with the user's profile
 * card, grouped navigation and Log out (>= lg), or a compact bar with a Menu button that opens
 * the same panel (< lg).
 */
export function PortalLayout({ user, onLogout, children }: { user: User; onLogout: () => void; children: ReactNode }) {
  return (
    <PortalProfileProvider>
      <Frame user={user} onLogout={onLogout}>
        {children}
      </Frame>
    </PortalProfileProvider>
  );
}
