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
let lag = false;

/**
 * In a browser, Next's `useSearchParams` catches up with `history.replaceState` a render later,
 * not in the same click. `setUrlLag(true)` makes the stand-in do the same (it tells components
 * on the next macrotask), so a test can catch a component that trusts a stale copy of the URL.
 * Reset with `setUrlLag(false)`.
 */
export const setUrlLag = (on: boolean) => {
  lag = on;
};
/** What components see. With lag on it trails the real URL until the next macrotask. */
let shown = "";
const notify = () => {
  shown = window.location.search;
  for (const l of listeners) l();
};

function patchHistory() {
  if (patched) return;
  patched = true;
  shown = window.location.search;
  const original = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args: Parameters<History["replaceState"]>) => {
    original(...args);
    if (lag) setTimeout(notify, 0);
    else notify();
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
  const search = useSyncExternalStore(subscribe, () => shown, () => "");
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** Puts the page at `path` (with its query) before a test renders. */
export function setUrl(path: string) {
  patchHistory();
  window.history.replaceState(null, "", path);
  notify(); // a starting URL is there before the first render, lag or not
}

/** Path and query the page is at now. */
export const currentUrl = () => `${window.location.pathname}${window.location.search}`;
