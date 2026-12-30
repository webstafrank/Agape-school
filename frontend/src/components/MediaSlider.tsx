"use client";

import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { Slide } from "@/content/slides";
import { SlideMedia } from "./SlideMedia";

type MediaSliderProps = {
  slides: Slide[];
  label: string;
  /** Auto-advance interval. Default SLIDE_INTERVAL_MS (5 seconds). */
  intervalMs?: number;
};

type PlayMode = "auto" | "playing" | "paused";

const noopSubscribe = () => () => {};

/** false during SSR and hydration, true afterwards — keeps first render identical to the server's. */
function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** How long before the slideshow moves on by itself. */
export const SLIDE_INTERVAL_MS = 5000;

const controlClass =
  "h-11 w-11 items-center justify-center rounded-full border border-surface-border text-primary-800 hover:bg-surface-muted";

/**
 * A filmstrip: photos side by side at one height, each at its own width, so nobody is cut out and no
 * photo needs filler around it whatever shape an admin uploads. It bleeds to both edges of the screen,
 * scrolls natively (swipe, trackpad), and also moves by itself, by buttons, dots and arrow keys.
 * The section around it must clip sideways overflow (see LifeAtAgape).
 */
export function MediaSlider({ slides, label, intervalMs = SLIDE_INTERVAL_MS }: MediaSliderProps) {
  // The server can't know the motion preference, so ignore it until hydrated.
  const hydrated = useHydrated();
  const prefersReduced = useReducedMotion() ?? false;
  const reduce = hydrated && prefersReduced;
  const [index, setIndex] = useState(0);
  // "auto" = play unless the user prefers reduced motion; buttons override it.
  const [mode, setMode] = useState<PlayMode>("auto");
  const [held, setHeld] = useState(false); // hover / focus / touch
  const strip = useRef<HTMLDivElement>(null);
  /** True while the visitor scrolls the strip by hand: then the position decides the slide, not the reverse. */
  const byHand = useRef(false);

  const count = slides.length;
  const autoplay = count > 1 && (mode === "playing" || (mode === "auto" && !reduce));
  const advancing = autoplay && !held;

  const goTo = useCallback(
    (target: number) => {
      const next = (target + count) % count;
      const el = strip.current;
      byHand.current = false;
      setIndex(next);
      if (!el) return;
      // Scrolls the strip only, never the page.
      const offset = (el.children[next] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft;
      el.scrollTo?.({ left: offset, behavior: reduce ? "auto" : "smooth" });
    },
    [count, reduce],
  );

  useEffect(() => {
    if (!advancing) return;
    const id = window.setInterval(() => goTo(index + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [advancing, goTo, intervalMs, index]);

  if (count === 0) return null;

  const onScroll = () => {
    const el = strip.current;
    if (!el || !byHand.current) return;
    const items = [...el.children] as HTMLElement[];
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    const distance = (i: number) => Math.abs(items[i].offsetLeft - items[0].offsetLeft - el.scrollLeft);
    setIndex(atEnd ? count - 1 : items.reduce((best, _, i) => (distance(i) < distance(best) ? i : best), 0));
  };
  const startByHand = () => {
    byHand.current = true;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") goTo(index + 1);
    else if (e.key === "ArrowLeft") goTo(index - 1);
    else return;
    e.preventDefault();
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
      onTouchStart={() => setHeld(true)}
      onTouchEnd={() => setHeld(false)}
      onKeyDown={onKeyDown}
    >
      <div data-focus-inset>
        <div
          ref={strip}
          // Focusable, so the strip can be scrolled from the keyboard.
          tabIndex={count > 1 ? 0 : undefined}
          role="group"
          aria-label={label}
          onScroll={onScroll}
          onWheel={startByHand}
          onTouchMove={startByHand}
          onPointerDown={startByHand}
          className="relative mx-[calc(50%-50vw)] flex snap-x snap-proximity scroll-px-4 gap-3 overflow-x-auto px-[calc(50vw-50%)] py-1 [scrollbar-width:none] sm:snap-none sm:gap-5"
        >
          {slides.map((slide, i) => (
            <figure key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} className="flex shrink-0 snap-start flex-col">
              <SlideMedia slide={slide} />
              {/* w-0 min-w-full: a long caption wraps under its photo instead of widening it. */}
              <figcaption className="mt-3 w-0 min-w-full font-display text-lg font-semibold leading-snug text-primary-900 lg:mt-4 lg:text-xl">
                {slide.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      {count > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3 lg:mt-6">
          <ul className="-ml-2.5 flex min-w-0 flex-1 items-center">
            {slides.map((s, i) => (
              <li key={i} className="min-w-0 max-w-11 flex-1">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Go to slide ${i + 1}: ${s.caption}`}
                  aria-current={i === index ? "true" : undefined}
                  className="flex h-11 w-full items-center justify-center"
                >
                  <span
                    className={`block h-2.5 rounded-full transition-all motion-reduce:transition-none ${
                      i === index ? "w-6 bg-primary-700" : "w-2.5 bg-primary-300 hover:bg-primary-400"
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => setMode(autoplay ? "paused" : "playing")}
              aria-label={autoplay ? "Pause slideshow" : "Play slideshow"}
              className={`flex ${controlClass}`}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                {autoplay ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}
              </svg>
            </button>
            <button type="button" onClick={() => goTo(index - 1)} aria-label="Previous slide" className={`hidden sm:flex ${controlClass}`}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <button type="button" onClick={() => goTo(index + 1)} aria-label="Next slide" className={`hidden sm:flex ${controlClass}`}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Announce changes only when the user drives them (WAI carousel pattern). */}
      <p className="sr-only" aria-live={advancing ? "off" : "polite"} aria-atomic="true" data-testid="slide-status">
        Slide {index + 1} of {count}: {slides[index].caption}
      </p>
    </section>
  );
}
