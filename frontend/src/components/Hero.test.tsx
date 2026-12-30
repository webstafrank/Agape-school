import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { homeHero } from "@/content/home";
import { heroMedia } from "@/content/photos";
import { site } from "@/content/site";
import { Hero } from "./Hero";

describe("Hero", () => {
  it("has one h1 that reads as the school's name and then its motto", () => {
    render(<Hero />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(`${site.name} ${site.motto}`);
  });

  it("shows the school's photo in full colour, described, loaded first, with no text or tint over it", () => {
    render(<Hero />);
    const img = screen.getByRole("img", { name: heroMedia.photo.alt });
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute("fetchpriority", "high");
    const media = img.closest(".isolate")!;
    expect(media).not.toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(media.querySelector('[class*="bg-primary-950"]')).toBeNull();
  });

  it("puts the photo first on phones and beside the text from lg, whatever the markup order", () => {
    render(<Hero />);
    const media = screen.getByRole("img").closest(".isolate")!;
    const text = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(media.className).toMatch(/(^|\s)order-1(\s|$)/);
    expect(text.className).toMatch(/(^|\s)order-2(\s|$)/);
    for (const el of [media, text]) expect(el.className).toContain("lg:order-none");
    // The Pause button lives in the media block, so it must come after the links in tab order.
    expect(text.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("offers the main action first", () => {
    render(<Hero />);
    const links = within(screen.getByRole("region")).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([homeHero.primaryCta.href, homeHero.secondaryCta.href]);
  });
});
