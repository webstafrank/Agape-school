/**
 * The site menu: the top-level links from `mainNav`, each with a dropdown of
 * the topics on that page.
 *
 * Topics are generated, not hand-written. Any block in a page's copy that has
 * both an `id` and a `heading` becomes a menu link to `<page>#<id>`, in the
 * order the blocks are written (which is the order the page shows them). So:
 *
 * - rename a heading in the copy and the menu label follows;
 * - add a block with an `id` + `heading` and it joins the menu, and the
 *   page must render an element with that id (navigation.test.tsx checks
 *   every link lands on a real target).
 */
import { about } from "./about";
import { academicSections, academicsOverview } from "./academics";
import { admissions } from "./admissions";
import { contact } from "./contact";
import { gallery } from "./gallery";
import { news } from "./news";
import type { PortalIconName } from "@/lib/portalIcons";
import { mainNav, type NavLink } from "./site";

/** Menu wording that isn't a page's own heading. */
export const menuCopy = {
  /** Accessible name of a page's topics button and list, e.g. "About topics". */
  topicsLabel: (page: string) => `${page} topics`,
  /** The phone tab bar (screen readers) and its last button, which opens the full menu. */
  tabBarLabel: "Quick links",
  tabMenu: "Menu",
  /** Heading of the call / email row at the foot of the phone menu. */
  talkToUs: "Talk to us",
  call: "Call",
  email: "Email",
};

/**
 * The phone tab bar: the pages parents open most, one thumb-tap away. Every other page is in the
 * Menu tab. `featured` is the site's main action and is drawn filled. Four links at most: with the
 * Menu button that is five tabs, the most that keep a comfortable width on a 320px phone.
 */
export const tabBar: (NavLink & { icon: PortalIconName; featured?: boolean })[] = [
  { label: "Home", href: "/", icon: "home" },
  { label: "Academics", href: "/academics", icon: "layers" },
  { label: "Apply", href: "/admissions", icon: "pencil", featured: true },
  { label: "Gallery", href: "/gallery", icon: "image" },
];

export type MenuItem = NavLink & {
  /** Links shown in this item's dropdown; absent for items with no topics. */
  topics?: NavLink[];
};

type Topic = { id: string; heading: string };

function isTopic(value: unknown): value is Topic {
  if (typeof value !== "object" || value === null) return false;
  const { id, heading } = value as Record<string, unknown>;
  return typeof id === "string" && id !== "" && typeof heading === "string" && heading !== "";
}

/** The `id` + `heading` blocks of a page's copy, as anchor links into `path`. */
export function topicsOf(path: string, copy: object): NavLink[] {
  return Object.values(copy)
    .filter(isTopic)
    .map((topic) => ({ label: topic.heading, href: `${path}#${topic.id}` }));
}

const topicsByPath: Record<string, NavLink[]> = {
  "/about": topicsOf("/about", about),
  "/academics": [
    // Each section has its own page, so those come first, then the overview's topics.
    ...academicSections.map((s) => ({ label: s.name, href: `/academics/${s.slug}` })),
    ...topicsOf("/academics", academicsOverview),
  ],
  "/admissions": topicsOf("/admissions", admissions),
  "/news": topicsOf("/news", news),
  "/gallery": topicsOf("/gallery", gallery),
  "/contact": topicsOf("/contact", contact),
};

export const siteMenu: MenuItem[] = mainNav.map((link) => {
  const topics = topicsByPath[link.href];
  return topics?.length ? { ...link, topics } : { ...link };
});
