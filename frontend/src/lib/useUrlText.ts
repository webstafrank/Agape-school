"use client";

import { useEffect, useEffectEvent, useState } from "react";

/** Whitespace-only text is no search: the lists leave it out of the URL. */
export const searchInUrl = (text: string) => (text.trim() ? text : "");

type State = { text: string; seen: string; pending: string[] };

/**
 * A search box whose text is kept in the URL.
 *
 * Typing stays local, so it never lags. `delay` ms after the last key the text goes to the URL
 * through `write`. The URL is the source of truth for everything else:
 *
 * - When the URL value changes because of something other than this box (Clear filters, Back,
 *   a link), the box takes the new value and any write still waiting is dropped. It does not
 *   hold on to a stale copy and write it back later.
 * - When the URL catches up with what this box wrote (its own echo, possibly one of several
 *   writes still in flight), the box keeps what has been typed since.
 *
 * `urlValue` is the value read from the URL. `write` sends a value to the URL.
 */
export function useUrlText(urlValue: string, write: (value: string) => void, delay = 300): [string, (text: string) => void] {
  const [state, setState] = useState<State>({ text: urlValue, seen: urlValue, pending: [] });
  let s = state;
  if (urlValue !== s.seen) {
    const echo = s.pending.indexOf(urlValue);
    s =
      echo >= 0
        ? { text: s.text, seen: urlValue, pending: s.pending.slice(echo + 1) }
        : { text: urlValue, seen: urlValue, pending: [] };
    // React's "adjust state when a prop changes" pattern: re-renders at once, before any effect.
    setState(s);
  }
  /** What the URL will say once every write already sent has landed. */
  const target = s.pending.length > 0 ? s.pending[s.pending.length - 1] : s.seen;
  const wanted = searchInUrl(s.text);
  // The latest `write` without restarting the wait each time the parent re-renders.
  const send = useEffectEvent((value: string) => {
    setState((p) => ({ ...p, pending: [...p.pending, value] }));
    write(value);
  });

  useEffect(() => {
    if (wanted === target) return;
    const t = setTimeout(() => send(wanted), delay);
    return () => clearTimeout(t);
  }, [wanted, target, delay]);

  return [s.text, (text) => setState((p) => ({ ...p, text }))];
}
