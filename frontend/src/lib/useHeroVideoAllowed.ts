"use client";

import { useSyncExternalStore } from "react";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

/** Network Information API; not in TypeScript's DOM lib (Chromium only). */
type Connection = EventTarget & { saveData?: boolean };

function connection(): Connection | undefined {
  return (navigator as Navigator & { connection?: Connection }).connection;
}

function reducedMotion(): MediaQueryList | undefined {
  return typeof window.matchMedia === "function" ? window.matchMedia(REDUCE_QUERY) : undefined;
}

/**
 * May the hero's background video load right now?
 * Only once the page has fully loaded (`document.readyState === "complete"`,
 * which is set just before the window `load` event), and never for visitors who
 * ask for reduced motion or for less data.
 */
export function heroVideoAllowed(): boolean {
  if (document.readyState !== "complete") return false;
  if (connection()?.saveData) return false;
  return !reducedMotion()?.matches;
}

function subscribe(onChange: () => void) {
  const motion = reducedMotion();
  const conn = connection();
  window.addEventListener("load", onChange);
  motion?.addEventListener?.("change", onChange);
  conn?.addEventListener?.("change", onChange);
  return () => {
    window.removeEventListener("load", onChange);
    motion?.removeEventListener?.("change", onChange);
    conn?.removeEventListener?.("change", onChange);
  };
}

/**
 * `heroVideoAllowed()` as live React state. False on the server and during
 * hydration, so the server HTML never names a video; flips to true after the
 * `load` event, and back to false if the visitor turns on reduced motion or
 * data saver while on the page.
 */
export function useHeroVideoAllowed(): boolean {
  return useSyncExternalStore(subscribe, heroVideoAllowed, () => false);
}

/** May the hero show its poster still? Any time on the client, except for visitors asking for less data. */
export function heroStillAllowed(): boolean {
  return !connection()?.saveData;
}

/**
 * `heroStillAllowed()` as live React state. False on the server and during hydration, so the
 * server HTML names no hero media (nothing preloads ahead of the page); true right after.
 */
export function useHeroStillAllowed(): boolean {
  return useSyncExternalStore(subscribe, heroStillAllowed, () => false);
}
