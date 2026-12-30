import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SlideMedia } from "./SlideMedia";

describe("SlideMedia", () => {
  it.each([
    ["a panorama", 1600, 730],
    ["a 4:3 photo", 1600, 1200],
    ["a tall photo", 600, 900],
  ])("%s gets a box of its own shape, so no face is ever cut off", (_, width, height) => {
    render(<SlideMedia slide={{ kind: "image", src: "/p.jpg", alt: "Pupils reading", caption: "Library", width, height }} />);
    const box = screen.getByRole("img", { name: "Pupils reading" }).parentElement!;
    expect(parseFloat(box.style.aspectRatio)).toBeCloseTo(width / height, 3);
  });
});
