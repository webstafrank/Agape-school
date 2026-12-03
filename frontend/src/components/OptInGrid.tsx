"use client";

import { useRef, useState } from "react";
import { optIns as copy } from "@/content/finance";
import { ApiError, financeApi, type FeeItem, type FinanceStudent, type StudentFeeOption } from "@/lib/api";
import { actionError } from "@/lib/errors";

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
  onChanged?: () => void;
}) {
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
      onChanged?.();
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

  return (
    <div>
      <h2 id={captionId} className="mb-3 text-xl font-bold text-primary-900">
        {classLabel}
        <span className="ml-2 text-base font-normal text-ink-muted">{copy.studentsCount(students.length)}</span>
      </h2>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      <div className="relative max-h-[70vh] max-w-full overflow-auto rounded-2xl border border-surface-border bg-surface">
        <table aria-labelledby={captionId} className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 left-0 z-30 border-b border-surface-border bg-surface-muted px-3 py-3 text-left font-bold text-primary-900">
                {copy.student}
              </th>
              {items.map((item) => {
                const n = students.filter((s) => ticks.has(keyOf(s.id, item.id))).length;
                return (
                  <th key={item.id} scope="col" className="sticky top-0 z-20 min-w-28 border-b border-surface-border bg-surface-muted px-2 py-3 text-center font-bold text-primary-900">
                    {item.name}
                    <span className="block text-xs font-normal text-ink-muted tabular-nums">{copy.count(n, students.length)}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const error = errors.get(s.id);
              const errorId = `optin-error-${s.id}`;
              return (
                <tr key={s.id}>
                  <th scope="row" className="sticky left-0 z-10 min-w-32 max-w-60 sm:min-w-40 border-b border-surface-border bg-surface px-3 py-2 text-left align-top">
                    <span className="block font-semibold text-primary-900">{s.name}</span>
                    <span className="block text-xs font-normal text-ink-muted">{s.username}</span>
                    {error && (
                      <span id={errorId} role="alert" className="mt-1 block text-xs font-semibold text-accent-800">
                        {error}
                      </span>
                    )}
                  </th>
                  {items.map((item) => {
                    const key = keyOf(s.id, item.id);
                    const checked = ticks.has(key);
                    const isPending = pending.has(key);
                    return (
                      <td key={item.id} className="border-b border-surface-border px-2 py-1 text-center align-middle">
                        <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg hover:bg-primary-50 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent-300">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={copy.tickLabel(item.name, s.name)}
                            aria-describedby={error ? errorId : undefined}
                            aria-busy={isPending || undefined}
                            onChange={(e) => void toggle(s, item, e.target.checked)}
                            className={`h-5 w-5 accent-primary-700 ${isPending ? "opacity-60" : ""}`}
                          />
                        </label>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
