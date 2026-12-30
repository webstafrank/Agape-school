import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SlideMedia } from "./SlideMedia";

describe("SlideMedia", () => {
  it.each([
    ["a wide photo", 1600, 730, "object-contain"],
    ["a 3:2 photo", 1500, 1000, "object-contain"],
    ["a tall photo", 600, 900, "object-contain"],
    ["a 4:3 photo", 1600, 1200, "object-cover object-top"],
    ["a slightly narrower photo", 1220, 1000, "object-cover object-top"],
  ])("%s never loses a head or a side to the frame", (_, width, height, classes) => {
    render(<SlideMedia slide={{ kind: "image", src: "/p.jpg", alt: "Pupils reading", caption: "Library", width, height }} />);
    expect(screen.getByRole("img", { name: "Pupils reading" })).toHaveClass(...classes.split(" "));
  });
});
