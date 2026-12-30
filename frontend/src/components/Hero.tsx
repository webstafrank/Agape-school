"use client";

import { m, useReducedMotion, type Variants } from "framer-motion";
import Link from "next/link";
import { homeHero } from "@/content/home";
import { heroMedia } from "@/content/photos";
import { site } from "@/content/site";
import type { HeroVideo } from "@/lib/api";
import { ctaOutline, ctaPrimary, splitMediaClass, splitTextClass } from "@/lib/styles";
import { HeaderMedia } from "./HeaderMedia";
import { MotionProvider } from "./MotionProvider";

// The "hidden" state is the same in both modes so server and client markup match; reduced motion
// only changes timing. It is an offset, never opacity: 0, so the heading is readable at first paint
// and with JavaScript off.
function variantsFor(reduce: boolean): { container: Variants; item: Variants } {
  return {
    container: { hidden: {}, show: { transition: reduce ? {} : { staggerChildren: 0.08 } } },
    item: { hidden: { y: 20 }, show: { y: 0, transition: reduce ? { duration: 0 } : { duration: 0.6, ease: "easeOut" } } },
  };
}

/**
 * The home page's first screen: the school's own clip in full colour, bleeding to the right edge
 * of the screen, with the motto beside it. On phones the clip leads, edge to edge, and the text
 * follows it, with the main action within the first screen.
 */
export function Hero({ video }: { video?: HeroVideo }) {
  const reduce = useReducedMotion() ?? false;
  const { container, item } = variantsFor(reduce);

  return (
    <MotionProvider>
      <section aria-labelledby="hero-heading" className={`flex flex-col bg-surface lg:grid lg:grid-cols-[2rem_minmax(0,5fr)_minmax(0,7fr)_2rem] xl:grid-cols-[minmax(2rem,1fr)_minmax(0,31rem)_minmax(0,45rem)_minmax(2rem,1fr)]`}>
        <m.div
          className={`${splitTextClass} order-2 flex flex-col items-start justify-center pb-12 pt-8 sm:py-14 lg:order-none lg:py-8`}
          variants={container}
          initial="hidden"
          animate="show"
        >
          {/* One heading: the school's name, then its motto as the large line. */}
          <m.h1 id="hero-heading" variants={item}>
            <span className="block font-sans text-base font-bold text-accent-700 sm:text-lg">{site.name}</span>{" "}
            <span className="mt-3 block text-[clamp(2.75rem,12.5vw,4.5rem)] font-extrabold leading-[1.02] tracking-tight lg:text-[clamp(3.25rem,5.2vw,5rem)]">
              {site.motto}
            </span>
          </m.h1>
          <m.p variants={item} className="mt-5 max-w-lg text-lg leading-relaxed text-ink-muted sm:mt-7 lg:text-xl lg:leading-relaxed">
            {homeHero.lead}
          </m.p>
          <m.div variants={item} className="mt-7 flex w-full flex-col gap-3 sm:mt-9 sm:w-auto sm:flex-row lg:max-xl:flex-col">
            <Link href={homeHero.primaryCta.href} className={ctaPrimary}>
              {homeHero.primaryCta.label}
            </Link>
            <Link href={homeHero.secondaryCta.href} className={ctaOutline}>
              {homeHero.secondaryCta.label}
            </Link>
          </m.div>
        </m.div>
        {/* After the text in the markup, so the Pause button comes last in tab order. */}
        <HeaderMedia
          photo={heroMedia.photo}
          video={video}
          className={`${splitMediaClass} order-1 aspect-[4/3] lg:order-none lg:rounded-bl-[6rem]`}
        />
      </section>
    </MotionProvider>
  );
}
