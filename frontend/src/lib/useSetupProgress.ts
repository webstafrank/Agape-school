"use client";

import { useCallback } from "react";
import { financeApi, type Grade, type Term } from "@/lib/api";
import { defaultTerm, GRADES } from "@/lib/finance";
import { useApi } from "@/lib/useApi";

export type SetupProgress = {
  /** The term the progress is for; null when the school has no terms yet. */
  term: Term | null;
  activeItems: number;
  /** Grades with at least one compulsory fee this term (they can be invoiced). */
  gradesPriced: Grade[];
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

export async function loadSetupProgress(termId?: number | null): Promise<SetupProgress> {
  const terms = await financeApi.terms();
  const term = defaultTerm(terms, termId) ?? null;
  const [items, structures, options, invoices] = await Promise.all([
    financeApi.feeItems(true),
    term ? financeApi.feeStructures({ term: term.id }) : Promise.resolve([]),
    financeApi.feeOptions(),
    term ? financeApi.invoices({ term: term.id, voided: false }) : Promise.resolve([]),
  ]);
  const priced = new Set(structures.filter((s) => !s.is_optional).map((s) => s.grade));
  return {
    term,
    activeItems: items.length,
    gradesPriced: GRADES.filter((g) => priced.has(g)),
    ticks: options.length,
    invoices: invoices.length,
  };
}

/** Setup progress for a term (default: the current term). Change `refreshKey` to reload. */
export function useSetupProgress(termId?: number | null, refreshKey = 0) {
  // refreshKey is a dependency on purpose: bumping it makes a new loader, which refetches.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => loadSetupProgress(termId), [termId, refreshKey]);
  return useApi(load);
}
