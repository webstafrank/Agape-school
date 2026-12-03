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
  /** Grades that have students this year, so they need fees. Empty when no students are placed. */
  gradesNeeded: Grade[];
  ticks: number;
  /** Open invoices for the term. */
  invoices: number;
  /** Students the next "generate" would bill (priced grade, no open invoice yet). */
  studentsToInvoice: number;
};

export type SetupStep = "items" | "fees" | "optIns" | "generate";

/** Grades with students this year that have no compulsory fee yet: they would not be billed. */
export function unpricedGrades(p: SetupProgress): Grade[] {
  const priced = new Set(p.gradesPriced);
  return p.gradesNeeded.filter((g) => !priced.has(g));
}

/** Priced grades among those that need fees (all priced grades when nobody is placed yet). */
export function pricedOfNeeded(p: SetupProgress): number {
  if (p.gradesNeeded.length === 0) return p.gradesPriced.length;
  const needed = new Set(p.gradesNeeded);
  return p.gradesPriced.filter((g) => needed.has(g)).length;
}

/** Every grade that has students is priced (or, with no students placed yet, at least one grade is). */
export function feesDone(p: SetupProgress): boolean {
  return p.gradesNeeded.length > 0 ? unpricedGrades(p).length === 0 : p.gradesPriced.length > 0;
}

/** Invoices exist and nobody billable is still waiting for one. A partial run is not "done". */
export function generateDone(p: SetupProgress): boolean {
  return p.invoices > 0 && p.studentsToInvoice === 0;
}

/**
 * The first required step not done yet (optional items are never "next").
 * Unpriced grades come before generating: a run now would silently skip their students.
 */
export function nextStep(p: SetupProgress): SetupStep | null {
  if (p.activeItems === 0) return "items";
  if (!feesDone(p)) return "fees";
  if (p.studentsToInvoice > 0) return "generate";
  return null;
}

const EMPTY = { activeItems: 0, gradesPriced: [], gradesLocked: [], gradesNeeded: [], ticks: 0, invoices: 0, studentsToInvoice: 0 };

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
    gradesNeeded: s.grades_with_students,
    ticks: s.opt_ins,
    invoices: s.open_invoices,
    studentsToInvoice: s.students_to_invoice,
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
