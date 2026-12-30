"use client";

import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { homeHero } from "@/content/home";
import type { HeroVideo } from "@/lib/api";
import {
  heroVideoReducer,
  initialHeroVideoState,
  nextClip,
  resolveClip,
  type ClipId,
  type Slot,
} from "@/lib/heroClips";
import { useHeroStillAllowed, useHeroVideoAllowed } from "@/lib/useHeroVideoAllowed";

/** With several clips, each plays at most this long before the next one. */
export const MAX_CLIP_MS = 10_000;
/** Length of the crossfade between clips (matches `duration-1000`). */
export const FADE_MS = 1000;
/** A next clip that hasn't started this long after it was asked to is skipped (slow or broken link). */
export const STALL_MS = 8000;

const SLOTS: Slot[] = [0, 1];

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const tabVisible = () => document.visibilityState !== "hidden";

/**
 * Muted, looping clip that fills its (relative, isolated) parent, in full colour: no text sits on
 * it (HeaderMedia), so it needs no tint.
 *
 * No video until the page has loaded, and none at all for reduced motion, data
 * saver, an empty list, or a browser that blocks autoplay. Without a video it
 * shows the first clip's poster still (client-only; not for data saver; nothing
 * if no clip has a poster, so whatever is behind this layer stays visible).
 * Two <video> slots crossfade between clips (state in lib/heroClips.ts): the
 * back slot gets its clip only once the first one plays, with preload
 * "metadata", so the first load downloads one clip. A single clip loops; a clip
 * that errors is dropped. Playback and the rotation timer stop while the hero
 * is off-screen, the tab is hidden, or the visitor pressed Pause (WCAG 2.2.2).
 */
export function HeroBackgroundVideo({
  videos,
  className = "",
  focus = "",
}: {
  videos: HeroVideo[];
  /** Extra classes for the moving picture only (e.g. a zoom), never the Pause button. */
  className?: string;
  /** object-position class for the clip, matching the photo it fades in over. */
  focus?: string;
}) {
  const allowed = useHeroVideoAllowed();
  const stillAllowed = useHeroStillAllowed();
  const tabShown = useSyncExternalStore(subscribeVisibility, tabVisible, () => true);
  const [state, dispatch] = useReducer(heroVideoReducer, initialHeroVideoState);
  const [onScreen, setOnScreen] = useState(true);
  const layer = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLVideoElement | null)[]>([null, null]);

  const all = videos.map((v) => v.id);
  const playable = all.filter((id) => !state.failed.includes(id));
  const frontId = resolveClip(all, playable, state.frontId);
  const multi = playable.length > 1;
  const backId = state.fading ? state.oldId : state.started && multi ? nextClip(playable, frontId) : null;
  const ready = frontId !== null && state.readyId === frontId;
  const clip = (id: ClipId | null) => videos.find((v) => v.id === id);
  const front = clip(frontId);
  const back = clip(backId);
  const ids: (ClipId | null)[] = state.front === 0 ? [frontId, backId] : [backId, frontId];

  const mounted = allowed && !state.blocked && front !== undefined;
  const active = mounted && !state.paused && onScreen && tabShown;
  const { wantNext, fading } = state;

  useEffect(() => {
    const el = layer.current;
    if (!mounted || !el) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, [mounted]);

  // Play the front slot (and the back one when it is time to move on); pause otherwise.
  useEffect(() => {
    const run = (el: HTMLVideoElement | null, id: ClipId | null, shouldPlay: boolean) => {
      if (!el || id === null) return;
      if (!shouldPlay) {
        el.pause();
        return;
      }
      el.muted = true;
      el.play()?.catch((err: unknown) => {
        const name = (err as { name?: string } | null)?.name;
        if (name === "AbortError") return; // interrupted by pause or a src change
        dispatch(name === "NotAllowedError" ? { type: "blocked" } : { type: "failed", id });
      });
    };
    // A front clip that has ended is waiting for the next one to fade in over it.
    // play() would rewind it to frame 0 (a visible jump), so leave it on its last
    // frame. Only the front: a reused back slot that ended earlier must restart.
    // And only while there is a next clip to fade to: if every other clip has
    // failed or stalled, the last one left plays (and loops) again.
    const frontEl = slots.current[state.front];
    run(frontEl, frontId, active && !(wantNext && frontEl?.ended && backId !== null));
    run(slots.current[1 - state.front], backId, active && wantNext);
  }, [active, wantNext, state.front, frontId, backId]);

  // Move on after MAX_CLIP_MS of actual playback; held while paused or hidden.
  useEffect(() => {
    if (!active || !ready || !multi || wantNext) return;
    const timer = window.setTimeout(() => dispatch({ type: "next" }), MAX_CLIP_MS);
    return () => window.clearTimeout(timer);
  }, [active, ready, multi, wantNext, frontId]);

  // A next clip that never starts (stalled network, a link that hangs without an
  // error) would freeze the rotation on the last frame. Give it STALL_MS of active
  // time, then skip it like a failed clip; the one after it is tried instead.
  useEffect(() => {
    if (!active || !wantNext || backId === null) return;
    const stalled = backId;
    const timer = window.setTimeout(() => dispatch({ type: "failed", id: stalled }), STALL_MS);
    return () => window.clearTimeout(timer);
  }, [active, wantNext, backId]);

  // Finish the crossfade: hide the old slot so it can load the following clip.
  useEffect(() => {
    if (!fading) return;
    const timer = window.setTimeout(() => dispatch({ type: "settled" }), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [fading]);

  if (!mounted) {
    // No video (reduced motion, autoplay blocked, every clip failed, or the page is still
    // loading): show the first clip's poster still, so the visitor sees the school. Client-only (the server HTML names no hero media) and never
    // for data saver. `unoptimized` keeps the exact poster URL the <video> uses later, so the
    // browser fetches it once.
    const still = videos.find((v) => !state.failed.includes(v.id) && v.poster_url) ?? videos.find((v) => v.poster_url);
    if (!still || !stillAllowed) return null;
    return (
      <div aria-hidden="true" data-testid="hero-still" className="pointer-events-none absolute inset-0 -z-20">
        <Image
          src={still.poster_url}
          alt=""
          fill
          sizes="100vw"
          unoptimized
          loading="eager"
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <>
      <div ref={layer} aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-20 ${className}`}>
        {SLOTS.map((slot) => {
          const id = ids[slot];
          const item = slot === state.front ? front : back;
          if (id === null || !item) return null;
          const isFront = slot === state.front;
          // Front: shown once it plays, or straight away when it has a poster.
          // Back: hidden, except the old clip stays under the fade-in.
          const shown = isFront ? ready || Boolean(item.poster_url) : fading;
          return (
            <video
              key={slot}
              ref={(el) => {
                slots.current[slot] = el;
              }}
              src={item.url}
              poster={isFront && !ready && item.poster_url ? item.poster_url : undefined}
              muted
              playsInline
              disablePictureInPicture
              disableRemotePlayback
              loop={isFront && !multi}
              preload={isFront ? "auto" : "metadata"}
              tabIndex={-1}
              data-slot={isFront ? "front" : "back"}
              className={`absolute inset-0 h-full w-full object-cover ${focus} transition-opacity duration-1000 motion-reduce:transition-none ${isFront ? "z-10" : ""} ${shown ? "opacity-100" : "opacity-0"}`}
              onPlaying={() => dispatch({ type: "playing", slot, id })}
              onEnded={() => isFront && dispatch({ type: "next" })}
              onError={() => dispatch({ type: "failed", id })}
            />
          );
        })}
      </div>

      {state.started && (
        <button
          type="button"
          onClick={() => dispatch({ type: "togglePause" })}
          className="absolute bottom-4 right-4 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-primary-950/75 sm:px-4 text-sm font-semibold text-ink-inverse backdrop-blur-sm transition-colors hover:bg-primary-900 sm:bottom-6 sm:right-6 lg:right-8"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
            {state.paused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h3v14H7zM14 5h3v14h-3z" />}
          </svg>
          <span className="max-sm:sr-only">{state.paused ? homeHero.videoToggle.play : homeHero.videoToggle.pause}</span>
        </button>
      )}
    </>
  );
}
