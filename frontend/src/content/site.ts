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
   * The school crest, shown top left in the header: the same fully transparent crest as the hero
   * (green line art only, every white part transparent, same co_white,e_make_transparent:40 step),
   * so the navy bar and the hero video show through it. Cloudinary scales it to 144px tall (3x the
   * 48px it is shown at) and picks the format (f_auto: WebP/AVIF keep the transparency).
   * width/height are the delivered size, so the browser reserves the right box before it loads.
   */
  logo: {
    src: "https://res.cloudinary.com/njy6wgkg/image/upload/co_white,e_make_transparent:40/f_auto,q_auto,h_144/v1797234724/agape-crest-transparent.png",
    width: 190,
    height: 144,
  },
  /**
   * The crest shown large on the right of the home hero: only its green line art, with every white
   * part (outside and inside) transparent, so the navy shows through (owner decision). Cloudinary
   * makes the white transparent (co_white,e_make_transparent:40; 40 is the tolerance: at 20, ~5k
   * off-white edge pixels stayed as speckles, at 40 none do), scales it to 1280px wide (2x the 640px it is shown at) and
   * picks the format (f_auto: WebP/AVIF keep the transparency). height is its height at that width.
   */
  heroCrest: {
    src: "https://res.cloudinary.com/njy6wgkg/image/upload/co_white,e_make_transparent:40/f_auto,q_auto,w_1280/v1797234724/agape-crest-transparent.png",
    width: 1280,
    height: 971,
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
