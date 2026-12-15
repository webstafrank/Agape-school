"use client";

import { m, useReducedMotion, type Variants } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { homeHero } from "@/content/home";
import { site } from "@/content/site";
import type { HeroVideo } from "@/lib/api";
import { ctaAccent, ctaOnDark, edgeContainerClass } from "@/lib/styles";
import { HeroBackgroundVideo } from "./HeroBackgroundVideo";
import { MotionProvider } from "./MotionProvider";

// The "hidden" state is the same in both modes so server and client markup
// match; reduced motion only changes timing (instant, no stagger).
//
// "hidden" is an offset only, never opacity: 0. The server HTML is painted before
// any JavaScript runs, so the heading is readable at first paint (it is the page's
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

/**
 * The home page's first screen. It fills the viewport (`min-h-svh`: the small viewport height,
 * so it doesn't jump when a phone's address bar hides) and starts under the sticky site header
 * (`-mt-16`, the header's height), which is transparent over it until the visitor scrolls.
 * Content taller than the screen (a short landscape phone) still grows the hero.
 *
 * `videos`: approved hero clips; they play behind the text after the page loads.
 */
export function Hero({ videos = [] }: { videos?: HeroVideo[] }) {
  const reduce = useReducedMotion() ?? false;
  const { container, item: child } = variantsFor(reduce);

  return (
    <MotionProvider>
      <section
        aria-labelledby="hero-heading"
        data-hero
        className="relative isolate -mt-16 flex min-h-svh flex-col overflow-hidden bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 text-ink-inverse"
      >
        {/* Decorative soft blue glows (gold over navy blends to grey-brown, so the gold stays on rules and buttons); drift slowly unless reduced motion is requested.
            A CSS animation on transform (not framer-motion): these are large blurred
            shapes, and a per-frame JS animation of them cost ~150ms of main-thread
            blocking on a mid-range phone. On the compositor they are painted once. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 animate-drift-a rounded-full bg-primary-300/25 blur-3xl will-change-transform motion-reduce:animate-none sm:h-96 sm:w-96"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 -z-10 h-72 w-72 animate-drift-b rounded-full bg-primary-400/30 blur-3xl will-change-transform motion-reduce:animate-none sm:h-96 sm:w-96"
        />
        {/* Grounds the bottom edge (scroll cue, Pause button) and eases into the next section. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-primary-950/70 to-transparent"
        />

        {/* pt: the header (4rem) plus breathing room; pb: room for the scroll cue and Pause button, and larger than pt so the centred text block sits a little above the middle.
            From lg the crest fills the right of the row; below lg there is no room beside the text,
            and the header already shows the crest. */}
        <div className={`${edgeContainerClass} flex flex-1 items-center justify-between gap-12 pb-36 pt-28 sm:pb-44 sm:pt-32`}>
          <m.div className="flex min-w-0 max-w-2xl flex-col items-start lg:max-w-3xl" variants={container} initial="hidden" animate="show">
            <m.p
              variants={child}
              className="inline-flex items-center gap-3 text-sm font-bold uppercase tracking-widest text-accent-300"
            >
              <span aria-hidden="true" className="h-1.5 w-8 rounded-full bg-accent-400" />
              {homeHero.eyebrowLabel}: {site.motto.replace(/\.$/, "")}
            </m.p>

            {/* The school name in capitals, always on one line (owner decision). Letter spacing opens up the
                caps. The size follows the screen width (vw), so the line fits from a 320px phone up; from
                lg the crest takes about 40% of the row, so the name scales down to the text column,
                and it stops growing at 3.75rem. */}
            <m.h1
              id="hero-heading"
              variants={child}
              className="mt-6 whitespace-nowrap text-[5.6vw] font-bold uppercase leading-[1.1] tracking-wide text-ink-inverse lg:text-[min(3.1vw,3.75rem)]"
            >
              {site.name}
            </m.h1>

            <m.p variants={child} className="mt-12 max-w-2xl text-lg leading-relaxed text-primary-100 sm:text-xl">
              {homeHero.lead}
            </m.p>

            <m.div variants={child} className="mt-14 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link href={homeHero.primaryCta.href} className={ctaAccent}>
                {homeHero.primaryCta.label}
              </Link>
              <Link href={homeHero.secondaryCta.href} className={ctaOnDark}>
                {homeHero.secondaryCta.label}
              </Link>
            </m.div>

            <m.ul
              variants={child}
              aria-label="Our sections"
              className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold text-primary-100"
            >
              {site.sections.map((name) => (
                <li key={name} className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent-400" />
                  {name}
                </li>
              ))}
            </m.ul>
          </m.div>

          {/* The crest, large, green line art only (its white parts are transparent). It grows in slightly; like the text, its start
              state is never opacity: 0, so it is visible at first paint. Decorative: the heading already names the
              school and the header crest carries the alt text, so screen readers don't hear it twice. */}
          <m.div
            className="hidden shrink-0 lg:block"
            initial={{ scale: 0.92 }}
            animate={{ scale: 1 }}
            transition={reduce ? { duration: 0 } : { duration: 0.9, delay: 0.3, ease: "easeOut" }}
          >
            <Image
              data-testid="hero-crest"
              src={site.heroCrest.src}
              alt=""
              width={site.heroCrest.width}
              height={site.heroCrest.height}
              unoptimized
              loading="eager"
              className="h-auto w-[min(40vw,640px)] drop-shadow-2xl"
            />
          </m.div>
        </div>

        {/* Scroll cue: an in-page link to the first section. The bob is CSS on transform and
            stops for reduced motion. Icon-only on phones, so it never meets the Pause button. */}
        <a
          href={`#${homeHero.scrollCue.target}`}
          aria-label={homeHero.scrollCue.label}
          className="group absolute bottom-5 left-1/2 inline-flex min-h-11 -translate-x-1/2 flex-col items-center gap-1 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-widest text-primary-100 transition-colors hover:text-ink-inverse sm:bottom-7"
        >
          <span aria-hidden="true" className="hidden sm:inline">
            {homeHero.scrollCue.label}
          </span>
          <span
            aria-hidden="true"
            className="flex h-10 w-10 animate-scroll-cue items-center justify-center rounded-full border-2 border-primary-200/50 transition-colors group-hover:border-ink-inverse motion-reduce:animate-none"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </a>

        {/* After the content so its Pause button comes last in tab order; the
            video itself sits behind the glows (-z-20). */}
        <HeroBackgroundVideo videos={videos} />
      </section>
    </MotionProvider>
  );
}
