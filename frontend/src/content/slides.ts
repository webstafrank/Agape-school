/**
 * Home page "Life at Agape" slider content.
 *
 * Media files never live in the repo — `src` must be a hosted URL
 * (e.g. Cloudinary). Only use admin-approved photos; no identifiable
 * children without parental consent.
 */

import { photos } from "./photos";

export type ImageSlide = {
  kind: "image";
  src: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
};

export type VideoSlide = {
  kind: "video";
  src: string;
  poster?: string;
  /** Describes the video for screen readers. */
  alt: string;
  caption: string;
};

/** Brand-colored stand-in for a slide with no photo yet. */
export type PlaceholderSlide = {
  kind: "placeholder";
  caption: string;
  tone: "primary" | "accent" | "deep";
};

export type Slide = ImageSlide | VideoSlide | PlaceholderSlide;

export const lifeAtAgape = {
  heading: "Life at Agape",
  lead: "A glimpse of learning, play, and community across our three sections.",
  link: { label: "See the gallery", href: "/gallery" },
  /**
   * Fallback only: the slider shows admin-approved gallery photos from the API
   * (see src/lib/slides.ts). These stills from the school's own
   * clips appear when there are none, or the API is down.
   */
  slides: [photos.assembly, photos.football, photos.lakeside, photos.primary].map((photo, i) => ({
    kind: "image" as const,
    src: photo.src,
    alt: photo.alt,
    caption: ["The whole school at assembly", "Our football team", "Lining up on the field", "Scouts at camp"][i],
    width: 1600,
    height: 900,
  })) satisfies Slide[] as Slide[],
};
