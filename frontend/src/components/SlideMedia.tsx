import Image from "next/image";
import type { Slide } from "@/content/slides";

const placeholderTone: Record<"primary" | "accent" | "deep", string> = {
  primary: "from-primary-700 via-primary-600 to-primary-400",
  accent: "from-accent-600 via-accent-500 to-accent-300",
  deep: "from-primary-950 via-primary-800 to-accent-700",
};

/** Every slide has this height; its width follows from its own shape. */
const heightClass = "h-52 sm:h-80 lg:h-[26rem]";
const boxClass = `relative ${heightClass} overflow-hidden rounded-2xl bg-primary-100`;

/** One slide's photo or clip at the strip's height and its own width, so nothing is cropped. */
export function SlideMedia({ slide }: { slide: Slide }) {
  if (slide.kind === "image") {
    const ratio = slide.width / slide.height;
    const px = (height: number) => `${Math.round(ratio * height)}px`;
    return (
      <div className={boxClass} style={{ aspectRatio: ratio.toFixed(4) }}>
        <Image
          src={slide.src}
          alt={slide.alt}
          fill
          sizes={`(min-width: 1024px) ${px(416)}, (min-width: 640px) ${px(320)}, ${px(208)}`}
          loading="lazy"
          draggable={false}
          className="object-cover"
        />
      </div>
    );
  }

  if (slide.kind === "video") {
    // Lazy (preload="none"), never autoplays, muted by default.
    return (
      <video
        className={`${heightClass} aspect-video rounded-2xl bg-primary-950 object-contain`}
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
      className={`${boxClass} flex aspect-[4/3] items-center justify-center bg-gradient-to-br ${placeholderTone[slide.tone]}`}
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
