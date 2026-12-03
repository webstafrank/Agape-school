"use client";

import { useRef, useState } from "react";
import { optIns as copy } from "@/content/finance";
import { ApiError, financeApi, type FeeItem, type FinanceStudent, type StudentFeeOption } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { useMediaQuery } from "@/lib/useMediaQuery";

const keyOf = (student: number, item: number) => `${student}:${item}`;

/**
 * One class's optional items: students down the side, active optional items across
 * the top, a tick box in every cell. A tick saves the moment it changes; the box
 * shows the new state at once and goes back, with the reason beside the student,
 * if the server refuses. Counts per item show how many in the class are ticked.
 */
export function OptInGrid({
  classLabel,
  students,
  items,
  options,
  onChanged,
}: {
  classLabel: string;
  students: FinanceStudent[];
  items: FeeItem[];
  options: StudentFeeOption[];
  /** Called after each saved change: true = ticked, false = unticked. */
  onChanged?: (on: boolean) => void;
}) {
  // Phones get one card per student; a table of many items would scroll sideways.
  const wide = useMediaQuery("(min-width: 640px)", true);
  // key -> opt-in id (0 while the add is in flight).
  const [ticks, setTicks] = useState(() => new Map(options.map((o) => [keyOf(o.student, o.fee_item), o.id])));
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [errors, setErrors] = useState<Map<number, string>>(() => new Map());
  const [announce, setAnnounce] = useState("");
  // Synchronous guard: a fast double tap can't send two requests for one box.
  const busy = useRef(new Set<string>());

  function setTick(key: string, id: number | null) {
    setTicks((prev) => {
      const next = new Map(prev);
      if (id === null) next.delete(key);
      else next.set(key, id);
      return next;
    });
  }

  function setPendingKey(key: string, on: boolean) {
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function setError(student: number, message: string | null) {
    setErrors((prev) => {
      if (message === null && !prev.has(student)) return prev;
      const next = new Map(prev);
      if (message === null) next.delete(student);
      else next.set(student, message);
      return next;
    });
  }

  async function toggle(student: FinanceStudent, item: FeeItem, on: boolean) {
    const key = keyOf(student.id, item.id);
    if (busy.current.has(key)) return;
    busy.current.add(key);
    const before = ticks.get(key) ?? null;
    setTick(key, on ? 0 : null); // optimistic
    setPendingKey(key, true);
    setError(student.id, null);
    try {
      if (on) {
        const created = await financeApi.addFeeOption(student.id, item.id);
        setTick(key, created.id);
      } else if (before) {
        try {
          await financeApi.removeFeeOption(before);
        } catch (err) {
          // Already gone (removed in another tab): the box is right as it is.
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
      }
      setAnnounce(copy.saved(item.name, student.name, on));
      onChanged?.(on);
    } catch (err) {
      setTick(key, before); // roll back
      const message = `${copy.failed(item.name, student.name)} ${actionError(err, "")}`.trim();
      setError(student.id, message);
      setAnnounce(message);
    } finally {
      busy.current.delete(key);
      setPendingKey(key, false);
    }
  }

  const captionId = "optin-caption";
  const counts = items.map((item) => students.filter((s) => ticks.has(keyOf(s.id, item.id))).length);

  /** One tick box. On phone cards the item name shows beside it; the accessible name is the same. */
  function box(s: FinanceStudent, item: FeeItem, withText: boolean) {
    const key = keyOf(s.id, item.id);
    const checked = ticks.has(key);
    const isPending = pending.has(key);
    const error = errors.get(s.id);
    return (
      <label
        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg hover:bg-primary-50 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent-300 ${
          withText ? `border px-3 ${checked ? "border-primary-400 bg-primary-50" : "border-surface-border"}` : "min-w-11 justify-center"
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          aria-label={copy.tickLabel(item.name, s.name)}
          aria-describedby={error ? `optin-error-${s.id}` : undefined}
          aria-busy={isPending || undefined}
          onChange={(e) => void toggle(s, item, e.target.checked)}
          className={`h-5 w-5 accent-primary-700 ${isPending ? "opacity-60" : ""}`}
        />
        {withText && (
          <span aria-hidden="true" className="text-sm font-semibold text-primary-900">
            {item.name}
          </span>
        )}
      </label>
    );
  }

  const errorNote = (s: FinanceStudent) =>
    errors.get(s.id) ? (
      <span id={`optin-error-${s.id}`} role="alert" className="mt-1 block text-xs font-semibold text-accent-800">
        {errors.get(s.id)}
      </span>
    ) : null;

  return (
    <div>
      <h2 id={captionId} className="mb-3 text-xl font-bold text-primary-900">
        {classLabel}
        <span className="ml-2 text-base font-normal text-ink-muted">{copy.studentsCount(students.length)}</span>
      </h2>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      {wide ? (
        <div className="relative max-h-[70vh] max-w-full overflow-auto rounded-2xl border border-surface-border bg-surface">
          <table aria-labelledby={captionId} className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th scope="col" className="sticky top-0 left-0 z-30 border-b border-surface-border bg-surface-muted px-3 py-3 text-left font-bold text-primary-900">
                  {copy.student}
                </th>
                {items.map((item, i) => (
                  <th key={item.id} scope="col" className="sticky top-0 z-20 min-w-28 border-b border-surface-border bg-surface-muted px-2 py-3 text-center font-bold text-primary-900">
                    {item.name}
                    <span className="block text-xs font-normal text-ink-muted tabular-nums">{copy.count(counts[i], students.length)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <th scope="row" className="sticky left-0 z-10 min-w-40 max-w-60 border-b border-surface-border bg-surface px-3 py-2 text-left align-top">
                    <span className="block font-semibold text-primary-900">{s.name}</span>
                    <span className="block text-xs font-normal text-ink-muted">{s.username}</span>
                    {errorNote(s)}
                  </th>
                  {items.map((item) => (
                    <td key={item.id} className="border-b border-surface-border px-2 py-1 text-center align-middle">
                      {box(s, item, false)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <ul aria-label={copy.countsLabel} className="mb-3 flex flex-wrap gap-2 text-xs font-bold">
            {items.map((item, i) => (
              <li key={item.id} className="rounded-full bg-primary-50 px-3 py-1 text-primary-900 ring-1 ring-primary-200 tabular-nums">
                {item.name}: {copy.count(counts[i], students.length)}
              </li>
            ))}
          </ul>
          <ul aria-labelledby={captionId} className="divide-y divide-surface-border rounded-2xl border border-surface-border bg-surface">
            {students.map((s) => (
              <li key={s.id} className="px-3 py-3">
                <p className="font-semibold text-primary-900">
                  {s.name} <span className="text-xs font-normal text-ink-muted">{s.username}</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {items.map((item) => (
                    <span key={item.id}>{box(s, item, true)}</span>
                  ))}
                </div>
                {errorNote(s)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
