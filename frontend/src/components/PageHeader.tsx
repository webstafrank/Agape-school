import type { ReactNode } from "react";
import type { HeroVideo } from "@/lib/api";
import { containerClass } from "@/lib/styles";
import { HeroBackgroundVideo } from "./HeroBackgroundVideo";

/**
 * Tint between a page header's video and its text. The text column is `max-w-3xl` (48rem) inside
 * the page container, so it reaches 78% of the width at 1024px (32px gutter + 768px) but only
 * 67.5% from 1280px (96px + 768px; wider screens only add margin). So the tint is a flat 75% below
 * xl and only eases off right of 70% from xl. primary-950 at 75% over a pure white frame keeps
 * white 8.1:1, primary-100 6.3:1 and accent-300 5.1:1 (the same numbers as the home hero's tint).
 */
export const PAGE_HEADER_TINT_CLASS =
  "bg-primary-950/75 xl:bg-transparent xl:bg-gradient-to-r xl:from-primary-950/85 xl:via-primary-950/75 xl:via-70% xl:to-primary-950/40";

type PageHeaderProps = {
  title: string;
  lead?: string;
  eyebrow?: string;
  /** A muted, looping clip behind the banner (after page load; never for reduced motion or data saver). */
  video?: HeroVideo;
  /** A taller banner, for pages whose header carries a video or actions (the academics pages). */
  tall?: boolean;
  children?: ReactNode;
};

/** Title banner at the top of inner pages: the hero's colours and eyebrow, at page-title scale. */
export function PageHeader({ title, lead, eyebrow, video, tall = false, children }: PageHeaderProps) {
  return (
    <header
      data-page-header
      className={`relative isolate overflow-hidden bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 text-ink-inverse ${
        tall ? "flex min-h-[30rem] items-center sm:min-h-[34rem] lg:min-h-[36rem]" : ""
      }`}
    >
      {/* A still echo of the hero's soft glow (no motion, nothing to reduce). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-28 -z-10 h-72 w-72 rounded-full bg-primary-400/30 blur-3xl sm:h-96 sm:w-96"
      />
      {/* pb: with a video, room under the text for the Pause button (bottom-right, 44px tall). */}
      <div className={`${containerClass} ${video ? "pb-24 pt-14 sm:pb-24 sm:pt-20 lg:pb-28 lg:pt-24" : "py-14 sm:py-20 lg:py-24"}`}>
        {eyebrow && (
          <p className="inline-flex items-center gap-3 text-sm font-bold uppercase tracking-widest text-accent-300">
            <span aria-hidden="true" className="h-1.5 w-8 rounded-full bg-accent-400" />
            {eyebrow}
          </p>
        )}
        <h1 className={`mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight text-ink-inverse sm:text-5xl ${tall ? "lg:text-6xl" : ""}`}>{title}</h1>
        {lead && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-primary-100 sm:text-xl">{lead}</p>}
        {children}
      </div>
      {/* Last, so its Pause button comes after the header's links in tab order. */}
      {video && <HeroBackgroundVideo videos={[video]} tintClass={PAGE_HEADER_TINT_CLASS} />}
    </header>
  );
}
