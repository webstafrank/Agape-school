"use client";

import { termPicker as copy } from "@/content/finance";
import type { Term } from "@/lib/api";
import { sortTerms } from "@/lib/finance";

/** Term dropdown for the finance pages, newest first, the current term marked. */
export function TermPicker({
  id,
  terms,
  value,
  onChange,
  label = copy.label,
}: {
  id: string;
  terms: Term[];
  value: number;
  onChange: (termId: number) => void;
  label?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold text-primary-900">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm sm:w-auto"
      >
        {sortTerms(terms)
          .reverse()
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
              {t.is_current ? ` (${copy.current})` : ""}
            </option>
          ))}
      </select>
    </div>
  );
}
