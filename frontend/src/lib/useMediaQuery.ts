"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * True while `query` matches (e.g. "(min-width: 1024px)"). Used where a phone needs a
 * different structure, not just different styling (fee table vs one card per grade),
 * so only one copy of the inputs is ever in the page. Before hydration, and where
 * matchMedia doesn't exist (tests), it answers `fallback`.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  const get = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : fallback);
  return useSyncExternalStore(subscribe, get, () => fallback);
}
