/**
 * Site-wide copy and navigation. Kept out of components so an admin can
 * later edit it without code changes.
 */

export type NavLink = {
  label: string;
  href: string;
};

export const site = {
  name: "Sindo Agape Education Center",
  shortName: "Agape",
  /**
   * The school crest, shown top left in the header. Cloudinary trims the white margin (e_trim),
   * scales it to 144px tall (3x the 48px it is shown at) and picks the format (f_auto).
   * width/height are the delivered size, so the browser reserves the right box before it loads.
   */
  logo: {
    src: "https://res.cloudinary.com/njy6wgkg/image/upload/e_trim/f_auto,q_auto,h_144/v1797090076/agapelogo.jpg",
    width: 190,
    height: 144,
  },
  /**
   * The same crest, large, beside the home page headline: up to 320px tall there (2xl), so 576px
   * stays sharp on a 1.8x screen and on 2x screens below 2xl. width/height are what Cloudinary
   * delivers after the trim (checked: 759x576).
   */
  crest: {
    src: "https://res.cloudinary.com/njy6wgkg/image/upload/e_trim/f_auto,q_auto,h_576/v1797090076/agapelogo.jpg",
    width: 759,
    height: 576,
  },
  motto: "Your future is here.",
  description:
    "Sindo Agape Education Center — Kindergarten, Primary, and Junior Secondary. Your future is here.",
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
    address: "Sindo Agape Education Center, Kenya",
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
