import Image from "next/image";
import type { Slide } from "@/content/slides";

const placeholderTone: Record<"primary" | "accent" | "deep", string> = {
  primary: "from-primary-700 via-primary-600 to-primary-400",
  accent: "from-accent-600 via-accent-500 to-accent-300",
  deep: "from-primary-950 via-primary-800 to-accent-700",
};

const FRAME_RATIO = 4 / 3 + 0.01;
/** Narrower than this, filling the frame would cut away more than about a tenth of the photo. */
const MIN_FILL_RATIO = 1.2;

/** Renders one slide's media, filling its (relatively positioned) parent. */
export function SlideMedia({ slide }: { slide: Slide }) {
  if (slide.kind === "image") {
    // Every slide has the same 4:3 frame. Photos close to that shape fill it and lose only a strip of
    // ground at the bottom, never a head or a side; the rest are shown whole on the frame's tint.
    const ratio = slide.width / slide.height;
    const fills = ratio >= MIN_FILL_RATIO && ratio <= FRAME_RATIO;
    return (
      <Image
        src={slide.src}
        alt={slide.alt}
        fill
        sizes="(min-width: 1280px) 690px, (min-width: 1024px) 56vw, 100vw"
        loading="lazy"
        draggable={false}
        className={fills ? "object-cover object-top" : "object-contain"}
      />
    );
  }

  if (slide.kind === "video") {
    // Lazy (preload="none"), never autoplays, muted by default.
    return (
      <video
        className="h-full w-full bg-primary-950 object-cover"
        src={slide.src}
        poster={slide.poster}
        aria-label={slide.alt}
        controls
        muted
        playsInline
        preload="none"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${placeholderTone[slide.tone]}`}
    >
      <svg viewBox="0 0 24 24" className="h-16 w-16 text-ink-inverse/40 sm:h-24 sm:w-24" fill="none" stroke="currentColor" strokeWidth={1.5}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="10" r="2" />
        <path d="M21 16l-5-5-8 8" />
      </svg>
      <span className="absolute right-3 top-3 rounded-full bg-primary-950/50 px-3 py-1 text-xs font-semibold text-ink-inverse">
        Photo coming soon
      </span>
    </div>
  );
}
