import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SlideMedia } from "./SlideMedia";

describe("SlideMedia", () => {
  it("shows a photo whole at any shape, so an upload never has a face cut off", () => {
    render(<SlideMedia slide={{ kind: "image", src: "/tall.jpg", alt: "Pupils reading", caption: "Library", width: 600, height: 900 }} />);
    // The box has the photo's own ratio (600:900), so object-cover has nothing to crop.
    expect(screen.getByRole("img", { name: "Pupils reading" }).parentElement!.style.aspectRatio).toMatch(/^0\.6667/);
  });
});
