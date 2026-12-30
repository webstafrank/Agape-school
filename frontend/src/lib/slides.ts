import type { ImageSlide, Slide } from "@/content/slides";
import type { GalleryItem } from "@/lib/api";

/** The home slider shows at most this many photos, lowest sort order first. Six keeps each dot a 44px tap target on a phone. */
export const MAX_HOME_SLIDES = 6;

/**
 * Turns admin-approved gallery photos into home-slider slides.
 * Videos are skipped (the slider is a photo carousel); the API already
 * returns approved items only, in the admin's sort order.
 */
export function gallerySlides(items: GalleryItem[]): ImageSlide[] {
  return items
    .filter((item) => item.kind === "photo" && item.url)
    .slice(0, MAX_HOME_SLIDES)
    .map((item) => ({
      kind: "image",
      src: item.url,
      alt: item.alt_text,
      caption: item.caption || item.title,
      width: item.width ?? 1600,
      height: item.height ?? 1200,
    }));
}

/** Gallery photos when there are any, otherwise the branded placeholders. */
export function homeSlides(items: GalleryItem[] | null, fallback: Slide[]): Slide[] {
  const photos = items ? gallerySlides(items) : [];
  return photos.length > 0 ? photos : fallback;
}
