import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { site } from "@/content/site";
import { edgeContainerClass } from "@/lib/styles";
import { Hero } from "./Hero";

function crestImage(container: HTMLElement): HTMLImageElement {
  const img = container.querySelector<HTMLImageElement>("[data-hero-crest] img");
  if (!img) throw new Error("hero crest not found");
  return img;
}

describe("Hero", () => {
  it("lines its text up with the header's school name: the full-width row, not the centred content column", () => {
    render(<Hero />);
    const row = screen.getByRole("heading", { level: 1 }).closest("div.flex-1");
    expect(row).not.toBeNull();
    for (const cls of edgeContainerClass.split(" ")) expect(row!.classList).toContain(cls);
    expect(row!.className).not.toMatch(/max-w-/);
  });

  it("headlines the school's full name, Sindo Agape Education Center", () => {
    render(<Hero />);
    expect(site.name).toBe("Sindo Agape Education Center");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sindo Agape Education Center");
  });

  it("shows the school crest large, loaded straight away, from the high-resolution Cloudinary copy", () => {
    const { container } = render(<Hero />);
    const img = crestImage(container);
    expect(img.getAttribute("src")).toBe(site.crest.src);
    expect(site.crest.src).toContain("h_576");
    expect(img).toHaveAttribute("width", String(site.crest.width));
    expect(img).toHaveAttribute("height", String(site.crest.height));
    expect(img).toHaveAttribute("loading", "eager");
    // Readable size: at least 112px tall on phones, 256-320px on wide screens (the header copy is 48px).
    expect(img).toHaveClass("h-28", "xl:h-64", "2xl:h-80");
  });

  it("treats the crest as decoration, so screen readers hear the school name once (from the headline)", () => {
    const { container } = render(<Hero />);
    expect(crestImage(container)).toHaveAttribute("alt", "");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  it("puts the crest above the text on small screens and on the right from lg, in the same row as the text", () => {
    const { container } = render(<Hero />);
    const tile = container.querySelector("[data-hero-crest]")!;
    const row = screen.getByRole("heading", { level: 1 }).closest("div.flex-1")!;
    const column = tile.parentElement!;
    expect(column.parentElement).toBe(row);
    expect(row).toHaveClass("flex-col", "lg:flex-row");
    // From lg: last in the row and centred in the space the text leaves.
    expect(column).toHaveClass("lg:order-last", "lg:flex-1", "lg:justify-center");
    // In source order the crest comes first, so on phones it sits above the motto line.
    expect(tile.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
