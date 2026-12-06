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
import { mainNav, type NavLink } from "./site";

/** Menu wording that isn't a page's own heading. */
export const menuCopy = {
  /** Accessible name of a page's topics button and list, e.g. "About topics". */
  topicsLabel: (page: string) => `${page} topics`,
};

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
