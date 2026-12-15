import { render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { homeHero } from "@/content/home";
import { site } from "@/content/site";
import type { GalleryItem } from "@/lib/api";
import Home, { revalidate } from "./page";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => motion.reduce };
});

const api = vi.hoisted(() => ({ getGallery: vi.fn(), getHeroVideos: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

beforeEach(() => {
  api.getHeroVideos.mockResolvedValue([]);
});

afterEach(() => {
  motion.reduce = false;
  api.getGallery.mockReset();
  api.getHeroVideos.mockReset();
});

/** The <Reveal> wrapper around an element: the nearest ancestor framer-motion styles inline. */
function revealOf(el: HTMLElement): HTMLElement {
  let node = el.parentElement;
  while (node && !node.style.opacity) node = node.parentElement;
  if (!node) throw new Error("no Reveal wrapper");
  return node;
}

function photo(overrides: Partial<GalleryItem>): GalleryItem {
  return {
    id: 1,
    kind: "photo",
    title: "Photo",
    caption: "",
    alt_text: "Alt",
    url: "https://lh3.googleusercontent.com/pw/demo=w2400",
    poster_url: "",
    width: 960,
    height: 801,
    youtube_id: null,
    ...overrides,
  };
}

/** The "Life at Agape" carousel (the outer page section shares its name). */
function slider() {
  const carousel = screen
    .getAllByRole("region", { name: "Life at Agape" })
    .find((el) => el.getAttribute("aria-roledescription") === "carousel");
  if (!carousel) throw new Error("Life at Agape carousel not found");
  return carousel;
}

describe("Home page", () => {
  it("shows approved gallery photos in the Life at Agape slider", async () => {
    api.getGallery.mockResolvedValueOnce([
      photo({ id: 1, title: "Gate", caption: "Welcome to Agape", alt_text: "The school front gate" }),
      photo({ id: 2, title: "Maths in the Primary section", alt_text: "Pupils at a chalkboard" }),
      photo({ id: 3, kind: "video", title: "Sports day", alt_text: "Relay race", url: "https://youtu.be/dQw4w9WgXcQ" }),
    ]);
    render(await Home());
    const region = slider();
    // First slide is the photo itself (next/image), captioned from the gallery item.
    expect(within(region).getByRole("img", { name: "The school front gate" })).toBeInTheDocument();
    expect(within(region).getAllByText("Welcome to Agape").length).toBeGreaterThan(0);
    // Two photos -> two slides; the video is not part of the photo slider.
    expect(within(region).getByRole("button", { name: "Go to slide 2: Maths in the Primary section" })).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: /Go to slide 3/ })).not.toBeInTheDocument();
    expect(within(region).queryByText("Photo coming soon")).not.toBeInTheDocument();
  });

  it("asks for photos only and refreshes within a minute (new approvals appear without a redeploy)", async () => {
    api.getGallery.mockResolvedValueOnce([]);
    await Home();
    expect(api.getGallery).toHaveBeenCalledWith("photo");
    expect(revalidate).toBe(60);
  });

  it("falls back to placeholder slides when there are no photos or the API is down", async () => {
    api.getGallery.mockResolvedValueOnce([]);
    const { unmount } = render(await Home());
    expect(within(slider()).getByText("Photo coming soon")).toBeInTheDocument();
    unmount();

    api.getGallery.mockRejectedValueOnce(new Error("network down"));
    render(await Home());
    expect(within(slider()).getByText("Photo coming soon")).toBeInTheDocument();
  });

  it("shows the school name as the hero heading, in capitals, with the motto on the line above", async () => {
    render(await Home());
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(site.name);
    expect(heading).toHaveClass("uppercase");
    const eyebrow = heading.previousElementSibling!;
    expect(eyebrow.textContent).toBe("Motto: Your future is here");
  });

  it("introduces all three school sections with links", async () => {
    render(await Home());
    const list = screen.getByRole("heading", { name: "Three sections, one journey" }).closest("section")!;
    for (const [name, href] of [
      ["Kindergarten", "/academics/kindergarten"],
      ["Primary", "/academics/primary"],
      ["Junior Secondary", "/academics/junior-secondary"],
    ]) {
      const heading = within(list).getByRole("heading", { level: 3, name });
      expect(heading.closest("a")).toHaveAttribute("href", href);
    }
  });

  it("links to Admissions from the hero", async () => {
    render(await Home());
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    expect(within(hero).getByRole("link", { name: "Apply for admission" })).toHaveAttribute("href", "/admissions");
  });

  it("fills the first screen, starting under the transparent header", async () => {
    render(await Home());
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    // Small-viewport height: no jump when a phone's address bar hides; grows if content is taller.
    expect(hero.className).toMatch(/(^|\s)min-h-svh(\s|$)/);
    // Pulled up by exactly the header's height (h-16), so it starts at the top of the screen.
    expect(hero.className).toMatch(/(^|\s)-mt-16(\s|$)/);
  });

  it("has a scroll cue that jumps to the first section, and stops bobbing under reduced motion", async () => {
    const { container } = render(await Home());
    const cue = screen.getByRole("link", { name: "Discover more" });
    expect(cue).toHaveAttribute("href", "#life-at-agape");
    const target = container.querySelector("#life-at-agape")!;
    expect(target).not.toBeNull();
    expect(within(target as HTMLElement).getByRole("heading", { level: 2, name: "Life at Agape" })).toBeInTheDocument();
    const bob = cue.querySelector(".animate-scroll-cue")!;
    expect(bob.className).toContain("motion-reduce:animate-none");
  });

  it("names the three sections in the hero", async () => {
    render(await Home());
    const list = screen.getByRole("list", { name: "Our sections" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Kindergarten",
      "Primary",
      "Junior Secondary",
    ]);
  });

  it("animates content in by default (sections wait until scrolled into view)", async () => {
    render(await Home());
    // The hero heading is the Largest Contentful Paint: it must be readable at first paint
    // (never opacity 0) and only starts slightly low, then slides up.
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.style.opacity).not.toBe("0");
    expect(heading.style.transform).toMatch(/translateY\(28px\)/);
    // The test IntersectionObserver never fires, so scroll reveals stay hidden.
    const sectionHeading = screen.getByRole("heading", { name: "Three sections, one journey" });
    await new Promise((r) => setTimeout(r, 100));
    expect(revealOf(sectionHeading)).toHaveStyle({ opacity: "0" });
  });

  it("drifts the hero glows on the compositor, and stops them under reduced motion", async () => {
    render(await Home());
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    const glows = [...hero.querySelectorAll('[aria-hidden="true"].blur-3xl')];
    expect(glows).toHaveLength(2);
    for (const glow of glows) {
      expect(glow.className).toMatch(/\banimate-drift-[ab]\b/);
      expect(glow.className).toContain("motion-reduce:animate-none");
      expect((glow as HTMLElement).style.transform).toBe(""); // no per-frame JS transform
    }
  });

  it("shows everything immediately, without movement, under reduced motion", async () => {
    motion.reduce = true;
    render(await Home());
    const hero = screen.getByRole("heading", { level: 1 });
    const sectionWrapper = revealOf(screen.getByRole("heading", { name: "Three sections, one journey" }));
    await waitFor(() => {
      expect(hero).toHaveStyle({ opacity: "1" });
      // Scroll reveals don't wait for the viewport when motion is reduced.
      expect(sectionWrapper).toHaveStyle({ opacity: "1" });
    });
    expect(hero.style.transform).toMatch(/^(none|)$/);
  });

  it("passes approved hero videos to the hero without naming them in the server HTML", async () => {
    api.getHeroVideos.mockResolvedValueOnce([
      { id: 9, url: "https://cdn.example/assembly.mp4", poster_url: "https://cdn.example/assembly.jpg", alt_text: "Assembly" },
    ]);
    const html = renderToString(await Home());
    expect(api.getHeroVideos).toHaveBeenCalled();
    expect(html).not.toContain("assembly.mp4");
    expect(html).not.toContain("assembly.jpg");
    expect(html).not.toContain("<video");
  });

  it("keeps the hero and plays the school's default clip when the hero video API is down", async () => {
    api.getHeroVideos.mockRejectedValueOnce(new Error("network down"));
    render(await Home());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(site.name);
    const clips = document.querySelectorAll("video");
    expect(clips).toHaveLength(1);
    expect(clips[0]).toHaveAttribute("src", homeHero.defaultVideo.url);
  });

  it("plays the school's default clip, looped, when an admin has chosen no hero clips", async () => {
    api.getHeroVideos.mockResolvedValueOnce([]);
    render(await Home());
    const clips = document.querySelectorAll("video");
    expect(clips).toHaveLength(1);
    expect(clips[0]).toHaveAttribute("src", homeHero.defaultVideo.url);
    expect(clips[0]).toHaveAttribute("poster", homeHero.defaultVideo.poster_url);
    expect(clips[0]).toHaveAttribute("loop");
  });

  it("plays the admin's chosen clips instead of the default one", async () => {
    api.getHeroVideos.mockResolvedValueOnce([
      { id: 9, url: "https://cdn.example/assembly.mp4", poster_url: "", alt_text: "Assembly" },
    ]);
    render(await Home());
    const srcs = [...document.querySelectorAll("video")].map((v) => v.getAttribute("src"));
    expect(srcs).toEqual(["https://cdn.example/assembly.mp4"]);
    expect(document.body.innerHTML).not.toContain(homeHero.defaultVideo.url);
  });

  it("renders identical server markup regardless of motion preference (no hydration mismatch)", async () => {
    // The server can't know the preference; if the client's first render differs,
    // React keeps the server's `opacity: 0` and content stays invisible.
    motion.reduce = false;
    const animated = renderToString(await Home());
    motion.reduce = true;
    const reduced = renderToString(await Home());
    expect(reduced).toBe(animated);
  });
});
