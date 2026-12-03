"use client";

import { useCallback } from "react";
import { financeApi, type Grade, type Term } from "@/lib/api";
import { defaultTerm } from "@/lib/finance";
import { useApi, type ApiState } from "@/lib/useApi";

export type SetupProgress = {
  /** The term the progress is for; null when the school has no terms yet. */
  term: Term | null;
  activeItems: number;
  /** Grades with at least one compulsory fee this term (they can be invoiced). */
  gradesPriced: Grade[];
  /** Grades invoiced this term: their fees are locked. */
  gradesLocked: Grade[];
  ticks: number;
  /** Open invoices for the term. */
  invoices: number;
};

export type SetupStep = "items" | "fees" | "optIns" | "generate";

/** The first required step not done yet (optional items are never "next"). */
export function nextStep(p: SetupProgress): SetupStep | null {
  if (p.activeItems === 0) return "items";
  if (p.gradesPriced.length === 0) return "fees";
  if (p.invoices === 0) return "generate";
  return null;
}

const EMPTY = { activeItems: 0, gradesPriced: [], gradesLocked: [], ticks: 0, invoices: 0 };

/** Two small requests: the term list, then one count-only setup summary for the term. */
export async function loadSetupProgress(termId?: number | null): Promise<SetupProgress> {
  const terms = await financeApi.terms();
  const term = defaultTerm(terms, termId) ?? null;
  if (!term) return { term: null, ...EMPTY };
  const s = await financeApi.setupStatus(term.id);
  return {
    term,
    activeItems: s.active_items,
    gradesPriced: s.grades_priced,
    gradesLocked: s.grades_locked,
    ticks: s.opt_ins,
    invoices: s.open_invoices,
  };
}

/**
 * Setup progress for a term (default: the current term). Change `refreshKey` to reload;
 * pages reload it after a save, never after each tick (see OptIns for the local count).
 */
export function useSetupProgress(termId?: number | null, refreshKey = 0) {
  // refreshKey is a dependency on purpose: bumping it makes a new loader, which refetches.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => loadSetupProgress(termId), [termId, refreshKey]);
  return useApi(load);
}

/** The same progress with the opt-in count moved by `delta` ticks made on this page. */
export function withTickDelta(state: ApiState<SetupProgress>, delta: number): ApiState<SetupProgress> {
  if (state.status !== "ready" || delta === 0) return state;
  return { status: "ready", data: { ...state.data, ticks: Math.max(0, state.data.ticks + delta) } };
}
