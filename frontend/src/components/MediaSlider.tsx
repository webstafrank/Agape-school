"use client";

import { AnimatePresence, m, useReducedMotion, type PanInfo } from "framer-motion";
import Image from "next/image";
import { useCallback, useEffect, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { Slide } from "@/content/slides";
import { SlideMedia } from "./SlideMedia";
import { MotionProvider } from "./MotionProvider";

const SWIPE_DISTANCE = 60; // px
const SWIPE_VELOCITY = 400; // px/s

/** Decides what a horizontal drag means: -1 = previous, 1 = next, 0 = stay. */
export function swipeDirection(offsetX: number, velocityX: number): -1 | 0 | 1 {
  if (offsetX < -SWIPE_DISTANCE || velocityX < -SWIPE_VELOCITY) return 1;
  if (offsetX > SWIPE_DISTANCE || velocityX > SWIPE_VELOCITY) return -1;
  return 0;
}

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

/** How long each slide shows before the slideshow moves on by itself. */
export const SLIDE_INTERVAL_MS = 5000;

export function MediaSlider({ slides, label, intervalMs = SLIDE_INTERVAL_MS }: MediaSliderProps) {
  // The server can't know the motion preference, so ignore it until hydrated.
  const hydrated = useHydrated();
  const prefersReduced = useReducedMotion() ?? false;
  const reduce = hydrated && prefersReduced;
  const [[index, direction], setPosition] = useState<[number, number]>([0, 0]);
  // "auto" = play unless the user prefers reduced motion; buttons override it.
  const [mode, setMode] = useState<PlayMode>("auto");
  const [held, setHeld] = useState(false); // hover / focus / touch

  const count = slides.length;
  const autoplay = count > 1 && (mode === "playing" || (mode === "auto" && !reduce));
  const advancing = autoplay && !held;

  const go = useCallback(
    (step: number) => setPosition(([i]) => [(i + step + count) % count, step]),
    [count],
  );
  const goTo = (target: number) => setPosition(([i]) => [target, target > i ? 1 : -1]);

  useEffect(() => {
    if (!advancing) return;
    const id = window.setInterval(() => go(1), intervalMs);
    return () => window.clearInterval(id);
  }, [advancing, go, intervalMs, index]);

  if (count === 0) return null;
  const slide = slides[index];
  const neighbours = [...new Set([(index + 1) % count, (index - 1 + count) % count])].filter(
    (i) => i !== index && slides[i].kind === "image",
  );

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
    else return;
    e.preventDefault();
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const step = swipeDirection(info.offset.x, info.velocity.x);
    if (step) go(step);
  };

  // Reduced motion: plain crossfade, no sliding.
  const offset = reduce ? 0 : 60;
  const variants = {
    enter: (dir: number) => ({ x: dir * offset, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir: number) => ({ x: dir * -offset, opacity: 0 }),
  };

  return (
    <MotionProvider>
      <section
        aria-roledescription="carousel"
        aria-label={label}
        className="relative lg:grid lg:grid-cols-12 lg:gap-x-10"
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
        <div className="relative isolate -mx-4 aspect-[4/3] overflow-hidden [container-type:size] sm:mx-0 sm:aspect-[3/2] lg:col-span-7 lg:aspect-[4/3]">
          {/* The photos either side, loaded ahead unseen, so moving on never shows an empty frame. */}
          {neighbours.map((i) => (
            <div key={`ahead-${i}`} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-0">
              <SlideMedia slide={slides[i]} />
            </div>
          ))}
          <AnimatePresence initial={false} custom={direction}>
            <m.div
              key={index}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${count}`}
              className="absolute inset-0 touch-pan-y"
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={reduce ? { duration: 0.2 } : { duration: 0.5, ease: "easeOut" }}
              drag={count > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={onDragEnd}
            >
              <SlideMedia slide={slide} />
            </m.div>
          </AnimatePresence>
        </div>

        <div className="lg:col-span-5 lg:flex lg:flex-col lg:justify-center">
          {/* Below the photo, not over it: captions stay readable and faces uncovered. Two lines reserved, so nothing below moves. */}
          <p aria-hidden="true" className="mt-4 min-h-14 font-display text-xl font-semibold leading-snug text-primary-900 lg:mt-0 lg:text-3xl lg:leading-snug">{slide.caption}</p>
          {count > 1 && (
            <div className="mt-2 flex items-center gap-3 lg:mt-6 lg:flex-col lg:items-start lg:gap-5">
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => setMode(autoplay ? "paused" : "playing")}
                  aria-label={autoplay ? "Pause slideshow" : "Play slideshow"}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-surface-border text-primary-800 hover:bg-surface-muted"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                    {autoplay ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  aria-label="Previous slide"
                  className="hidden h-11 w-11 items-center justify-center rounded-full border border-surface-border text-primary-800 hover:bg-surface-muted sm:flex"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  aria-label="Next slide"
                  className="hidden h-11 w-11 items-center justify-center rounded-full border border-surface-border text-primary-800 hover:bg-surface-muted sm:flex"
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </button>
              </div>
              <ul className="flex min-w-0 flex-1 items-center lg:order-first lg:grid lg:w-full lg:flex-none lg:grid-cols-3 lg:gap-3">
                {slides.map((s, i) => (
                  <li key={i} className="min-w-0 max-w-11 flex-1 lg:max-w-none">
                    <button
                      type="button"
                      onClick={() => goTo(i)}
                      aria-label={`Go to slide ${i + 1}: ${s.caption}`}
                      aria-current={i === index ? "true" : undefined}
                      className="flex h-11 w-full items-center justify-center lg:h-auto"
                    >
                      {s.kind === "image" && (
                        <span
                          className={`relative hidden aspect-[4/3] w-full overflow-hidden rounded-lg transition-opacity motion-reduce:transition-none lg:block ${
                            i === index ? "ring-4 ring-accent-400" : "opacity-70 hover:opacity-100"
                          }`}
                        >
                          <Image src={s.src} alt="" fill sizes="176px" className="object-cover" />
                        </span>
                      )}
                      <span
                        className={`block h-2.5 rounded-full transition-all motion-reduce:transition-none ${s.kind === "image" ? "lg:hidden" : ""} ${
                          i === index ? "w-6 bg-primary-700" : "w-2.5 bg-primary-200 hover:bg-primary-300"
                        }`}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Announce changes only when the user drives them (WAI carousel pattern). */}
        <p className="sr-only" aria-live={advancing ? "off" : "polite"} aria-atomic="true" data-testid="slide-status">
          Slide {index + 1} of {count}: {slide.caption}
        </p>
      </section>
    </MotionProvider>
  );
}
