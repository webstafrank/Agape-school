"use client";

import { useEffect, useRef, useState } from "react";
import { studentSearch as copy } from "@/content/finance";
import { financeApi, type FinanceStudent } from "@/lib/api";
import { fieldClass, labelClass } from "@/lib/styles";

/** How many matches to list; more means the name typed is too short to be useful. */
export const SEARCH_LIMIT = 20;
/** Wait this long after the last key before searching, so typing a name is one request. */
export const SEARCH_DELAY_MS = 250;

type State =
  | { status: "idle" }
  | { status: "searching" }
  | { status: "ready"; q: string; students: FinanceStudent[] }
  | { status: "error" };

/**
 * Finds a student by name or admission number and hands the one picked to `onPick`.
 * Every word typed must match (the server checks first name, last name and admission no.),
 * so "Amy Kamau" works. Answers that arrive out of order are dropped: only the latest counts.
 */
export function StudentSearch({ onPick, initialQuery = "" }: { onPick: (s: FinanceStudent) => void; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState<State>({ status: "idle" });
  const latest = useRef(0);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) {
      latest.current += 1; // forget any search still in flight
      return;
    }
    const ticket = ++latest.current;
    const timer = setTimeout(() => {
      setState({ status: "searching" });
      financeApi.students({ q }).then(
        (students) => ticket === latest.current && setState({ status: "ready", q, students }),
        () => ticket === latest.current && setState({ status: "error" }),
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [q]);

  // Results belong to the words they were found for: while newer words wait for their search,
  // the old list is neither shown nor clickable, so a quick typist can't pick a stale row.
  const shown: State =
    q.length < 2 ? { status: "idle" } : state.status === "ready" && state.q !== q ? { status: "searching" } : state;
  const students = shown.status === "ready" ? shown.students.slice(0, SEARCH_LIMIT) : [];
  const status =
    q.length === 1
      ? copy.tooShort
      : shown.status === "searching"
        ? copy.searching
        : shown.status === "ready"
          ? `${copy.results(shown.students.length)}${shown.students.length > SEARCH_LIMIT ? ` ${copy.more(SEARCH_LIMIT)}` : ""}`
          : "";

  return (
    <div>
      <label htmlFor="student-search" className={labelClass}>{copy.label}</label>
      <p id="student-search-hint" className="text-sm text-ink-muted">{copy.hint}</p>
      <input
        id="student-search"
        type="search"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        value={query}
        maxLength={60}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={copy.placeholder}
        aria-describedby="student-search-hint student-search-status"
        className={`${fieldClass} min-h-11 text-lg`}
      />
      <p id="student-search-status" role="status" aria-live="polite" className="mt-2 min-h-6 text-sm font-semibold text-primary-800">
        {status}
      </p>
      {shown.status === "error" && (
        <p role="alert" className="mt-1 font-semibold text-accent-800">{copy.failed}</p>
      )}
      {students.length > 0 && (
        <ul aria-label={copy.label} className="mt-2 divide-y divide-surface-border overflow-hidden rounded-2xl border border-surface-border bg-surface">
          {students.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s)}
                aria-label={copy.pick(s.name || s.username, s.username, s.school_class?.name ?? copy.noClass)}
                className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-primary-50 focus-visible:bg-primary-50"
              >
                <span>
                  <span className="block font-bold text-primary-900">{s.name || s.username}</span>
                  <span className="block text-sm text-ink-muted">{s.username}</span>
                </span>
                <span className="text-sm text-ink-muted">{s.school_class?.name ?? copy.noClass}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
