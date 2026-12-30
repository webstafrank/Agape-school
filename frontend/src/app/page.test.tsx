import { render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { homeHero } from "@/content/home";
import { lifeAtAgape } from "@/content/slides";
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

// jsdom has no media playback; the hero clip now renders in every test, so stub play/pause.
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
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

  it("falls back to stills from the school's own clips when there are no photos or the API is down", async () => {
    const first = lifeAtAgape.slides[0];
    if (first.kind !== "image") throw new Error("the fallback must be real photos, not placeholders");
    for (const answer of [() => api.getGallery.mockResolvedValueOnce([]), () => api.getGallery.mockRejectedValueOnce(new Error("network down"))]) {
      answer();
      const { unmount } = render(await Home());
      expect(within(slider()).getByRole("img", { name: first.alt })).toBeInTheDocument();
      expect(within(slider()).queryByText("Photo coming soon")).toBeNull();
      unmount();
    }
  });

  it("opens with the school name and motto as the only h1", async () => {
    render(await Home());
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(`${site.name} ${site.motto}`);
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

  it("explains the school's name and links to the story", async () => {
    render(await Home());
    const region = screen.getByRole("region", { name: /Agape” means selfless love/ });
    expect(within(region).getByRole("link", { name: /our story/i })).toHaveAttribute("href", "/about#story");
  });

  it("animates content in by default (sections wait until scrolled into view)", async () => {
    render(await Home());
    // The hero heading is the Largest Contentful Paint: it must be readable at first paint
    // (never opacity 0) and only starts slightly low, then slides up.
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.style.opacity).not.toBe("0");
    expect(heading.style.transform).toMatch(/translateY\(20px\)/);
    // The test IntersectionObserver never fires, so scroll reveals stay hidden.
    const sectionHeading = screen.getByRole("heading", { name: "Three sections, one journey" });
    await new Promise((r) => setTimeout(r, 100));
    expect(revealOf(sectionHeading)).toHaveStyle({ opacity: "0" });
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

  it("always plays the school's own hero clip, muted and looped, and never asks for admin hero clips", async () => {
    render(await Home());
    const clips = document.querySelectorAll("video");
    expect(clips).toHaveLength(1);
    expect(clips[0]).toHaveAttribute("src", homeHero.video.url);
    expect(clips[0]).not.toHaveAttribute("poster"); // the photo under it is already on screen
    expect(clips[0]).toHaveAttribute("loop");
    expect((clips[0] as HTMLVideoElement).muted).toBe(true);
    expect(api.getHeroVideos).not.toHaveBeenCalled();
  });

  it("does not name the hero clip in the server HTML (it loads only after the page has)", async () => {
    const html = renderToString(await Home());
    expect(html).not.toContain("herovid.mp4");
    expect(html).not.toContain("<video");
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
