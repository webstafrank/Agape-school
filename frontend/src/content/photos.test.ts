import { describe, expect, it } from "vitest";
import { academicSections } from "./academics";
import { homeHero } from "./home";
import { heroMedia, photos } from "./photos";

/** Child safety: page photos may only be frames of clips the school already publishes. */
describe("page photos", () => {
  const upload = (url: string) => url.match(/\/(v\d+\/[a-z0-9]+)\.(?:mp4|jpg)$/)?.[1];
  const published = [homeHero.video, ...academicSections.map((s) => s.video!)].map((v) => upload(v.url));

  it.each(Object.entries({ ...photos, hero: heroMedia.photo }))("%s is a still from a published school clip, with a description", (_, photo) => {
    expect(upload(photo.src)).toBeDefined();
    expect(published).toContain(upload(photo.src));
    expect(photo.alt.length).toBeGreaterThan(20);
  });

  it("the home hero's photo, poster and clip share one starting frame and one crop", () => {
    expect(homeHero.video.poster_url).toBe(heroMedia.photo.src);
    const window = (url: string) => url.match(/c_crop[^/]*/)?.[0];
    expect(window(homeHero.video.url)).toBeDefined();
    expect(window(homeHero.video.url)).toBe(window(heroMedia.photo.src));
    const second = homeHero.video.url.match(/\/so_([\d.]+),eo_/)?.[1];
    expect(heroMedia.photo.src).toContain(`/so_${second},`);
  });

  it("each section's photo comes from that section's own clip", () => {
    for (const s of academicSections) expect(upload(s.photo.src), s.slug).toBe(upload(s.video!.url));
  });
});
