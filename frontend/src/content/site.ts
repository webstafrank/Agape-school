/**
 * Site-wide copy and navigation. Kept out of components so an admin can
 * later edit it without code changes.
 */

export type NavLink = {
  label: string;
  href: string;
};

export const site = {
  name: "Agape Education Center",
  shortName: "Agape",
  motto: "Your future is here.",
  description:
    "Agape Education Center — Kindergarten, Primary, and Junior Secondary. Your future is here.",
  sections: ["Kindergarten", "Primary", "Junior Secondary"],
  /** Dates and times on the site are shown in the school's local time. */
  timeZone: "Africa/Nairobi",
  locale: "en-KE",
  /**
   * Public URL of the website, used for canonical links, the sitemap, and
   * social-share previews. Set NEXT_PUBLIC_SITE_URL in production.
   */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  contact: {
    // Placeholder details — replace with the school's real contact info.
    phone: "+254 713 506 404",
    email: "agapeeducationcenter@gmail.com",
    address: "Agape Education Center, Kenya",
  },
} as const;

export const mainNav: NavLink[] = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  { label: "Academics", href: "/academics" },
  { label: "Admissions", href: "/admissions" },
  { label: "News & Events", href: "/news" },
  { label: "Gallery", href: "/gallery" },
  { label: "Contact", href: "/contact" },
];

export const portalLink: NavLink = { label: "Portal login", href: "/login" };
/** The same link once signed in: /login sends a signed-in user straight to their own portal. */
export const portalLinkSignedIn: NavLink = { label: "My portal", href: "/login" };
