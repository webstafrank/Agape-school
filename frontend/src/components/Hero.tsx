"use client";

import { m, useReducedMotion, type Variants } from "framer-motion";
import Link from "next/link";
import { homeHero } from "@/content/home";
import { site } from "@/content/site";
import type { HeroVideo } from "@/lib/api";
import { HeroBackgroundVideo } from "./HeroBackgroundVideo";
import { MotionProvider } from "./MotionProvider";

// The "hidden" state is the same in both modes so server and client markup
// match; reduced motion only changes timing (instant, no stagger).
//
// "hidden" is an offset only, never opacity: 0. The server HTML is painted before
// any JavaScript runs, so the motto is readable at first paint (it is the page's
// Largest Contentful Paint) and with JS off; the slide is a flourish on top.
function variantsFor(reduce: boolean): { container: Variants; item: Variants } {
  return {
    container: {
      hidden: {},
      show: { transition: reduce ? {} : { staggerChildren: 0.15, delayChildren: 0.1 } },
    },
    item: {
      hidden: { y: 28 },
      show: { y: 0, transition: reduce ? { duration: 0 } : { duration: 0.7, ease: "easeOut" } },
    },
  };
}

/** `videos`: approved hero clips; they play behind the text after the page loads. */
export function Hero({ videos = [] }: { videos?: HeroVideo[] }) {
  const reduce = useReducedMotion() ?? false;
  const { container, item: child } = variantsFor(reduce);

  return (
    <MotionProvider>
      <section
        aria-labelledby="hero-heading"
        className="relative isolate overflow-hidden bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 text-ink-inverse"
      >
        {/* Decorative warm glows; drift slowly unless reduced motion is requested.
            A CSS animation on transform (not framer-motion): these are large blurred
            shapes, and a per-frame JS animation of them cost ~150ms of main-thread
            blocking on a mid-range phone. On the compositor they are painted once. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 animate-drift-a rounded-full bg-accent-400/25 blur-3xl will-change-transform motion-reduce:animate-none sm:h-96 sm:w-96"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 -z-10 h-72 w-72 animate-drift-b rounded-full bg-primary-400/30 blur-3xl will-change-transform motion-reduce:animate-none sm:h-96 sm:w-96"
        />

        <m.div
          className="mx-auto flex max-w-content flex-col items-start px-4 py-20 sm:px-6 sm:py-28 lg:py-36"
          variants={container}
          initial="hidden"
          animate="show"
        >
          <m.p
            variants={child}
            className="text-sm font-bold uppercase tracking-widest text-accent-300"
          >
            {homeHero.eyebrow}
          </m.p>

          <m.h1
            id="hero-heading"
            variants={child}
            className="mt-4 max-w-3xl text-5xl font-bold leading-tight text-ink-inverse sm:text-6xl lg:text-7xl"
          >
            {site.motto}
          </m.h1>

          <m.p variants={child} className="mt-6 max-w-2xl text-lg text-primary-100 sm:text-xl">
            {homeHero.lead}
          </m.p>

          <m.div variants={child} className="mt-10 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link
              href={homeHero.primaryCta.href}
              className="rounded-full bg-accent-400 px-7 py-3 text-center text-base font-bold text-primary-950 shadow-lg transition-colors hover:bg-accent-300"
            >
              {homeHero.primaryCta.label}
            </Link>
            <Link
              href={homeHero.secondaryCta.href}
              className="rounded-full border-2 border-primary-200/60 px-7 py-3 text-center text-base font-bold text-ink-inverse transition-colors hover:border-ink-inverse hover:bg-primary-800"
            >
              {homeHero.secondaryCta.label}
            </Link>
          </m.div>
        </m.div>

        {/* After the content so its Pause button comes last in tab order; the
            video itself sits behind the glows (-z-20). */}
        <HeroBackgroundVideo videos={videos} />
      </section>
    </MotionProvider>
  );
}
