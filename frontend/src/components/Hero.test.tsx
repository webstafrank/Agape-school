import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { site } from "@/content/site";
import { edgeContainerClass } from "@/lib/styles";
import { Hero } from "./Hero";

describe("Hero", () => {
  it("lines its text up with the header's school name: the full-width row, not the centred content column", () => {
    render(<Hero />);
    const row = screen.getByRole("heading", { level: 1 }).closest("div.flex-1");
    expect(row).not.toBeNull();
    for (const cls of edgeContainerClass.split(" ")) expect(row!.classList).toContain(cls);
    expect(row!.className).not.toMatch(/max-w-/);
  });

  it("keeps the school name on one line at every width", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(site.name);
    expect(h1.className).toContain("whitespace-nowrap");
    // Fixed rem steps (text-4xl...) overflow a phone on one line; the size has to follow the viewport.
    expect(h1.className).not.toMatch(/(^|\s)(sm:|md:|lg:)?text-(4xl|5xl|6xl)(\s|$)/);
    expect(h1.className).toMatch(/text-\[[\d.]+vw\]/);
  });

  it("shows the frameless crest on the right from lg, decorative so the name is not read twice", () => {
    render(<Hero />);
    const crest = screen.getByTestId("hero-crest");
    expect(crest).toHaveAttribute("src", site.heroCrest.src);
    expect(crest).toHaveAttribute("alt", "");
    expect(crest).toHaveAttribute("width", String(site.heroCrest.width));
    expect(crest).toHaveAttribute("height", String(site.heroCrest.height));
    // A transparent-background image: never the boxed JPG the header uses.
    expect(site.heroCrest.src).not.toContain("agapelogo.jpg");
    expect(site.heroCrest.src).toMatch(/\.png$/);
    // Every white part of the crest is transparent too (owner decision), not just the outer box.
    expect(site.heroCrest.src).toContain("co_white,e_make_transparent");
    // Hidden on small screens, after the text in the same row.
    const wrap = crest.parentElement!;
    expect(wrap.className).toMatch(/\bhidden\b/);
    expect(wrap.className).toContain("lg:block");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.compareDocumentPosition(crest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
