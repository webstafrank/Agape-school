/**
 * The site menu is generated from the page copy. These tests pin down the
 * generation rules and, most importantly, that every topic link lands on a
 * real target: an element with that id on the rendered page, or a real
 * academics section page.
 */
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutPage from "@/app/about/page";
import SectionPage, { generateStaticParams } from "@/app/academics/[section]/page";
import AcademicsPage from "@/app/academics/page";
import AdmissionsPage from "@/app/admissions/page";
import ContactPage from "@/app/contact/page";
import GalleryPage from "@/app/gallery/page";
import NewsPage from "@/app/news/page";
import { about } from "./about";
import { academicSections, academicsOverview } from "./academics";
import { siteMenu, topicsOf } from "./navigation";
import { mainNav } from "./site";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
// The API-backed pages render their sections only when the API answers, even
// with nothing to show (empty states), which is the case the menu links into.
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getPosts: async () => [],
  getGallery: async () => [],
}));

afterEach(cleanup);

describe("topicsOf", () => {
  it("turns every block with an id and a heading into an anchor link, in written order", () => {
    const copy = {
      title: "Ignored: no id",
      first: { id: "first", heading: "First topic", text: "…" },
      notes: ["also ignored"],
      noHeading: { id: "orphan" },
      emptyId: { id: "", heading: "Nope" },
      second: { id: "second", heading: "Second topic" },
    };
    expect(topicsOf("/page", copy)).toEqual([
      { label: "First topic", href: "/page#first" },
      { label: "Second topic", href: "/page#second" },
    ]);
  });

  it("follows the copy: a renamed heading renames the menu link", () => {
    const renamed = { ...about, values: { ...about.values, heading: "What we stand for" } };
    expect(topicsOf("/about", renamed)).toContainEqual({ label: "What we stand for", href: "/about#values" });
  });
});

describe("siteMenu", () => {
  it("keeps mainNav's items, labels, and order", () => {
    expect(siteMenu.map(({ label, href }) => ({ label, href }))).toEqual(mainNav);
  });

  it("gives every page except Home a topic menu", () => {
    for (const item of siteMenu) {
      if (item.href === "/") expect(item.topics).toBeUndefined();
      else expect(item.topics?.length, item.label).toBeGreaterThan(0);
    }
  });

  it("lists the About topics in page order, labelled with the page's own headings", () => {
    const aboutMenu = siteMenu.find((i) => i.href === "/about")!;
    expect(aboutMenu.topics).toEqual([
      { label: about.story.heading, href: "/about#story" },
      { label: about.mission.heading, href: "/about#mission" },
      { label: about.vision.heading, href: "/about#vision" },
      { label: about.values.heading, href: "/about#values" },
      { label: about.welcome.heading, href: "/about#welcome" },
    ]);
  });

  it("lists the three academics section pages first, then the overview topics", () => {
    const academics = siteMenu.find((i) => i.href === "/academics")!;
    expect(academics.topics).toEqual([
      ...academicSections.map((s) => ({ label: s.name, href: `/academics/${s.slug}` })),
      { label: academicsOverview.curriculum.heading, href: "/academics#curriculum" },
      { label: academicsOverview.approach.heading, href: "/academics#approach" },
    ]);
  });

  it("never repeats a link within one menu", () => {
    for (const item of siteMenu) {
      const hrefs = item.topics?.map((t) => t.href) ?? [];
      expect(new Set(hrefs).size, item.label).toBe(hrefs.length);
    }
  });
});

const pages: Record<string, () => Promise<ReactElement> | ReactElement> = {
  "/about": () => <AboutPage />,
  "/academics": () => <AcademicsPage />,
  "/admissions": () => <AdmissionsPage />,
  "/news": () => NewsPage(),
  "/gallery": () => GalleryPage(),
  "/contact": () => <ContactPage />,
};

const topicLinks = siteMenu.flatMap((item) => (item.topics ?? []).map((topic) => ({ menu: item.label, ...topic })));

describe("every menu topic lands on a real target", () => {
  it.each(topicLinks.filter((t) => t.href.includes("#")))("$menu › $label ($href)", async ({ href }) => {
    const [path, id] = href.split("#");
    const page = pages[path];
    expect(page, `no page renderer registered for ${path}`).toBeDefined();
    render(await page());
    const target = document.getElementById(id);
    expect(target, `${href} has no element with id="${id}"`).not.toBeNull();
    // The target is (or names) the topic, so screen readers land in the right place.
    const label = target!.getAttribute("aria-label") ?? target!.textContent;
    expect(label).toContain(topicLinks.find((t) => t.href === href)!.label);
  });

  it.each(topicLinks.filter((t) => !t.href.includes("#")))("$menu › $label ($href)", async ({ href }) => {
    const slug = href.replace("/academics/", "");
    expect(generateStaticParams()).toContainEqual({ section: slug });
    const { container } = render(await SectionPage({ params: Promise.resolve({ section: slug }) }));
    expect(container.querySelector("h1")).not.toBeNull();
  });

  it("ids are unique on each page", async () => {
    for (const [path, page] of Object.entries(pages)) {
      const { container, unmount } = render(await page());
      const ids = Array.from(container.querySelectorAll("[id]"), (el) => el.id);
      expect(new Set(ids).size, `duplicate id on ${path}: ${ids}`).toBe(ids.length);
      unmount();
    }
  });
});
