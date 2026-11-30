import { describe, expect, it } from "vitest";
import type { Slide } from "@/content/slides";
import type { GalleryItem } from "@/lib/api";
import { gallerySlides, homeSlides, MAX_HOME_SLIDES } from "./slides";

function item(overrides: Partial<GalleryItem>): GalleryItem {
  return {
    id: 1,
    kind: "photo",
    title: "Title",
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

const fallback: Slide[] = [{ kind: "placeholder", caption: "Coming soon", tone: "primary" }];

describe("gallerySlides", () => {
  it("maps photos to image slides, preferring the caption and falling back to the title", () => {
    expect(
      gallerySlides([
        item({ id: 1, title: "Gate", caption: "Welcome", alt_text: "Front gate" }),
        item({ id: 2, title: "Maths", caption: "", width: null, height: null }),
      ]),
    ).toEqual([
      { kind: "image", src: item({}).url, alt: "Front gate", caption: "Welcome", width: 960, height: 801 },
      { kind: "image", src: item({}).url, alt: "Alt", caption: "Maths", width: 1600, height: 1200 },
    ]);
  });

  it("skips videos and keeps the API's order", () => {
    const slides = gallerySlides([
      item({ id: 1, title: "A" }),
      item({ id: 2, kind: "video", title: "V", url: "https://youtu.be/dQw4w9WgXcQ" }),
      item({ id: 3, title: "B" }),
    ]);
    expect(slides.map((s) => s.caption)).toEqual(["A", "B"]);
  });

  it(`caps the slider at ${MAX_HOME_SLIDES} photos`, () => {
    const many = Array.from({ length: MAX_HOME_SLIDES + 3 }, (_, i) => item({ id: i, title: `P${i}` }));
    const slides = gallerySlides(many);
    expect(slides).toHaveLength(MAX_HOME_SLIDES);
    expect(slides[0].caption).toBe("P0");
  });
});

describe("homeSlides", () => {
  it("uses gallery photos when there are any", () => {
    expect(homeSlides([item({ title: "Gate" })], fallback).map((s) => s.caption)).toEqual(["Gate"]);
  });

  it("falls back when the API failed, returned nothing, or returned only videos", () => {
    expect(homeSlides(null, fallback)).toBe(fallback);
    expect(homeSlides([], fallback)).toBe(fallback);
    expect(homeSlides([item({ kind: "video", url: "https://youtu.be/dQw4w9WgXcQ" })], fallback)).toBe(fallback);
  });
});
