/**
 * A stand-in for Next's `useSearchParams` that reads the real jsdom URL and re-renders when
 * `history.replaceState` changes it, the way Next's router does in a browser. List tests use it
 * so they prove the URL really changes (and the list follows it), not that a mocked router was
 * called. Wire it in with
 *   vi.mock("next/navigation", async () => ({ ..., useSearchParams: (await import("@/test/url")).useUrlSearchParams }))
 * and set the starting URL with setUrl() before rendering.
 */
import { useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let patched = false;

function patchHistory() {
  if (patched) return;
  patched = true;
  const original = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args: Parameters<History["replaceState"]>) => {
    original(...args);
    for (const l of listeners) l();
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useUrlSearchParams(): URLSearchParams {
  patchHistory();
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** Puts the page at `path` (with its query) before a test renders. */
export function setUrl(path: string) {
  patchHistory();
  window.history.replaceState(null, "", path);
}

/** Path and query the page is at now. */
export const currentUrl = () => `${window.location.pathname}${window.location.search}`;
