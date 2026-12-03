"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { feeGrid as copy, gradeLabels, moneyProblems } from "@/content/finance";
import { ApiError, financeApi, type FeeItem, type FeeStructure, type Grade, type Term } from "@/lib/api";
import { actionError, describeError } from "@/lib/errors";
import { cellKey, diffFeeGrid, gridItems, GRADES, initialValues, lockedGrades, settleLimited, type FeeChange } from "@/lib/finance";
import { centsToInput, formatCents, parseMoney, toCents, type Cents } from "@/lib/money";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { PortalIcon } from "./PortalIcon";

/** Fee rows written at once on Save: enough to be quick, few enough for a phone on a weak link. */
const SAVE_CONCURRENCY = 6;

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "done"; ok: number; failed: number }
  | { kind: "blocked"; count: number }
  | { kind: "error"; message: string };

/** What a cell should count as for totals: its typed amount when valid, else nothing. */
function centsOf(value: string | undefined): Cents | null {
  const p = parseMoney(value ?? "");
  return p.ok && !p.empty ? p.cents : null;
}

/** First message in a 400 body for `field`, or null. */
function messageFor(data: unknown, field: string): string | null {
  if (!data || typeof data !== "object") return null;
  const v = (data as Record<string, unknown>)[field];
  const msg = [v].flat().filter((m): m is string => typeof m === "string").join(" ");
  return msg || null;
}

function run(term: Term, c: FeeChange): Promise<FeeStructure | null> {
  switch (c.op) {
    case "create":
      return financeApi.createFeeStructure({ term: term.id, grade: c.grade, fee_item: c.item, amount: c.amount });
    case "update":
      return financeApi.updateFeeStructure(c.id, c.amount);
    case "delete":
      return financeApi.deleteFeeStructure(c.id);
  }
}

/**
 * The term's fee table: fee items down the side, grades across the top, every
 * cell an amount. One explicit Save sends only what changed (create, update or
 * delete per cell). Each cell saves on its own, so if some fail the rest still
 * land, and the failed ones stay typed in with the reason next to them (or next to
 * the grade, when the whole grade is locked). Phones get one card per grade.
 */
export function FeeGrid({
  term,
  items,
  structures,
  onSaved,
  onDirtyChange,
}: {
  term: Term;
  items: FeeItem[];
  structures: FeeStructure[];
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const wide = useMediaQuery("(min-width: 1024px)", true);
  // The table starts from `structures`. If the parent passes a new list without remounting,
  // start again from it (React's "reset state when a prop changes" pattern, below).
  const [source, setSource] = useState(structures);
  const [rows, setRows] = useState(structures);
  const [values, setValues] = useState(() => initialValues(gridItems(items, structures), structures));
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [gradeErrors, setGradeErrors] = useState<Partial<Record<Grade, string>>>({});
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const inputs = useRef(new Map<string, HTMLInputElement | null>());
  const saveButton = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const latest = useRef(values);
  useEffect(() => {
    latest.current = values;
  }, [values]);

  if (source !== structures) {
    setSource(structures);
    setRows(structures);
    setValues(initialValues(gridItems(items, structures), structures));
    setServerErrors({});
    setGradeErrors({});
    setTouched(new Set());
    setAttempted(false);
    setStatus({ kind: "idle" });
  }
  // Rows: every active item, plus inactive items priced when loaded or now, so a cleared
  // inactive price stays visible (marked "Will be removed") until the next load.
  const shown = useMemo(() => gridItems(items, [...source, ...rows]), [items, source, rows]);

  const locked = useMemo(() => lockedGrades(rows), [rows]);
  const saved = useMemo(() => new Map(rows.map((r) => [cellKey(r.fee_item, r.grade), r])), [rows]);
  const { changes, invalid } = diffFeeGrid(shown, rows, values);
  const changedKeys = new Set([...changes.map((c) => c.key), ...invalid.keys()]);
  const dirty = changedKeys.size > 0;
  const saving = status.kind === "saving";

  useUnsavedGuard(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const errorFor = (key: string): string | undefined => {
    const problem = invalid.get(key);
    if (problem) return attempted || touched.has(key) ? moneyProblems[problem] : undefined;
    return changedKeys.has(key) ? serverErrors[key] : undefined;
  };

  // Reading order for keyboard moves: down a grade's column on the table, down the card on a phone.
  const compulsory = shown.filter((i) => !i.is_optional);
  const optional = shown.filter((i) => i.is_optional);
  const ordered = [...compulsory, ...optional];
  const editable = (item: FeeItem, grade: Grade) =>
    !locked.has(grade) && (item.is_active || saved.has(cellKey(item.id, grade)));

  function focusKey(key: string) {
    const el = inputs.current.get(key);
    if (!el) return;
    el.focus();
    el.select();
  }

  function update(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setServerErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (status.kind !== "idle" && status.kind !== "saving") setStatus({ kind: "idle" });
  }

  // Editable cells by position (rows in reading order, grades across); null = not editable.
  // Keyboard moves skip locked grades and unpriced inactive items, which are plain text.
  const grid = ordered.map((item) => GRADES.map((g) => (editable(item, g) ? cellKey(item.id, g) : null)));

  function move(r: number, c: number, dr: number, dc: number): boolean {
    for (let i = r + dr, j = c + dc; i >= 0 && i < grid.length && j >= 0 && j < GRADES.length; i += dr, j += dc) {
      const k = grid[i][j];
      if (k) {
        focusKey(k);
        return true;
      }
    }
    return false;
  }

  /** The first (step 1) or last (step -1) editable cell of the nearest grade column beyond c. */
  function jumpColumn(c: number, step: 1 | -1): boolean {
    const rowsInOrder = step === 1 ? grid : [...grid].reverse();
    for (let j = c + step; j >= 0 && j < GRADES.length; j += step) {
      const hit = rowsInOrder.find((row) => row[j]);
      if (hit) {
        focusKey(hit[j]!);
        return true;
      }
    }
    return false;
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, item: FeeItem, grade: Grade) {
    const r = ordered.findIndex((i) => i.id === item.id);
    const c = GRADES.indexOf(grade);
    const key = cellKey(item.id, grade);
    const el = e.currentTarget;
    const len = el.value.length;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? len;
    const whole = start === 0 && end === len;
    switch (e.key) {
      case "Enter":
        e.preventDefault(); // Enter never submits from a cell: it moves on, down the grade.
        if (e.shiftKey) {
          if (!move(r, c, -1, 0)) jumpColumn(c, -1);
        } else if (!move(r, c, 1, 0) && !jumpColumn(c, 1)) saveButton.current?.focus();
        return;
      case "ArrowDown":
        if (move(r, c, 1, 0)) e.preventDefault();
        return;
      case "ArrowUp":
        if (move(r, c, -1, 0)) e.preventDefault();
        return;
      case "ArrowLeft":
        // Leave the box only when the caret is at its start, or everything is selected.
        if ((len === 0 || whole || end === 0) && move(r, c, 0, -1)) e.preventDefault();
        return;
      case "ArrowRight":
        if ((len === 0 || whole || start === len) && move(r, c, 0, 1)) e.preventDefault();
        return;
      case "Escape": {
        const original = saved.get(key);
        const back = original ? centsToInput(toCents(original.amount)) : "";
        if (values[key] !== back) {
          e.preventDefault();
          update(key, back);
        }
        return;
      }
    }
  }

  async function save() {
    // The ref is set synchronously, so a double click can't send everything twice.
    if (inFlight.current || saving || !dirty) return;
    if (invalid.size) {
      setAttempted(true);
      setStatus({ kind: "blocked", count: invalid.size });
      const first = ordered.flatMap((i) => GRADES.map((g) => cellKey(i.id, g))).find((k) => invalid.has(k));
      if (first) focusKey(first);
      return;
    }
    inFlight.current = true;
    setStatus({ kind: "saving" });
    const sent = changes.map((c) => ({ change: c, value: values[c.key] ?? "" }));
    const results = await settleLimited(sent, SAVE_CONCURRENCY, ({ change }) => run(term, change));

    let next = rows;
    const cellErrors: Record<string, string> = {};
    const newGradeErrors: Partial<Record<Grade, string>> = {};
    const succeeded = new Map<string, string>(); // key -> what the cell should now show
    let sessionEnded = false;
    results.forEach((res, i) => {
      const { change, value } = sent[i];
      if (res.status === "fulfilled") {
        if (change.op === "delete") {
          next = next.filter((r) => r.id !== change.id);
          succeeded.set(change.key, value);
        } else {
          const row = res.value as FeeStructure;
          next = change.op === "create" ? [...next, row] : next.map((r) => (r.id === row.id ? row : r));
          succeeded.set(change.key, value);
        }
        return;
      }
      const err = res.reason;
      if (describeError(err).kind === "session") sessionEnded = true;
      const gradeMsg = err instanceof ApiError && err.status === 400 ? messageFor(err.data, "grade") : null;
      if (gradeMsg) {
        newGradeErrors[change.grade] = gradeMsg;
        cellErrors[change.key] = copy.seeGradeNote;
      } else {
        const fieldMsg =
          err instanceof ApiError && err.status === 400
            ? (messageFor(err.data, "amount") ?? messageFor(err.data, "fee_item") ?? messageFor(err.data, "non_field_errors"))
            : null;
        cellErrors[change.key] = fieldMsg ?? actionError(err, copy.failed);
      }
    });
    const failed = Object.keys(cellErrors).length;

    // A lock error means the server knows something we don't: fetch the table again so
    // newly locked grades turn read-only. If that fails, keep what we worked out locally.
    if (Object.keys(newGradeErrors).length) {
      try {
        next = await financeApi.feeStructures({ term: term.id });
      } catch {
        // keep `next`
      }
    }
    const nowLocked = lockedGrades(next);
    const freshSaved = new Map(next.map((r) => [cellKey(r.fee_item, r.grade), r]));

    // Saved cells show the saved amount, unless the bursar typed over them during the save.
    setValues((prev) => {
      const out = { ...prev };
      for (const [key, value] of succeeded) {
        if ((latest.current[key] ?? "") !== value) continue;
        const row = freshSaved.get(key);
        out[key] = row ? centsToInput(toCents(row.amount)) : "";
      }
      // Locked grades always show what is saved: nothing typed there can be kept.
      for (const item of shown) {
        for (const grade of nowLocked) {
          const key = cellKey(item.id, grade);
          const row = freshSaved.get(key);
          out[key] = row ? centsToInput(toCents(row.amount)) : "";
        }
      }
      return out;
    });
    setRows(next);
    setServerErrors(cellErrors);
    setGradeErrors(newGradeErrors);
    setTouched(new Set());
    setAttempted(false);
    inFlight.current = false;
    setStatus(sessionEnded ? { kind: "error", message: copy.sessionEnded } : { kind: "done", ok: succeeded.size, failed });
    if (succeeded.size) onSaved?.();
    if (failed) {
      const first = sent.find(({ change }) => cellErrors[change.key] && !nowLocked.has(change.grade));
      if (first) focusKey(first.change.key);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save();
  }

  // Ctrl/Cmd+S saves from anywhere on the page, never the browser's "Save page".
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Totals per grade, from what is on screen (so they move as you type), in integer cents.
  const totals = new Map<Grade, { compulsory: Cents; optional: Cents; optionalList: string[] }>();
  for (const grade of GRADES) {
    let comp = 0;
    let opt = 0;
    const list: string[] = [];
    for (const item of shown) {
      const c = centsOf(values[cellKey(item.id, grade)]);
      if (c === null) continue;
      if (item.is_optional) {
        opt += c;
        list.push(`${item.name} ${formatCents(c)}`);
      } else comp += c;
    }
    totals.set(grade, { compulsory: comp, optional: opt, optionalList: list });
  }

  const lockedList = GRADES.filter((g) => locked.has(g));
  const lockedNoteId = `fee-locked-note-${term.id}`;
  const captionId = `fee-caption-${term.id}`;

  function renderInput(item: FeeItem, grade: Grade, label: string) {
    const key = cellKey(item.id, grade);
    const value = values[key] ?? "";
    const row = saved.get(key);
    if (!editable(item, grade)) {
      // Locked grades and unpriced inactive items are plain text, never a box to type in.
      return (
        <span className={`block min-h-11 py-2.5 text-right text-base tabular-nums ${row ? "font-semibold text-ink" : "text-ink-muted"}`}>
          <span className="sr-only">{label}: </span>
          {row ? (
            centsToInput(toCents(row.amount))
          ) : (
            <>
              <span aria-hidden="true">·</span>
              <span className="sr-only"> {copy.noFee}</span>
            </>
          )}
          {locked.has(grade) && <span className="sr-only"> ({copy.lockedShort})</span>}
        </span>
      );
    }
    const error = errorFor(key);
    const isChanged = changedKeys.has(key);
    const removing = isChanged && value.trim() === "" && !!row;
    const noteId = `fee-note-${item.id}-${grade}`;
    const describedBy = error || isChanged ? noteId : "";
    const style = error
      ? "border-2 border-accent-700 bg-accent-50 font-bold text-accent-900"
      : isChanged
        ? "border-2 border-dashed border-primary-500 bg-primary-50 font-bold text-primary-900"
        : "border border-surface-border bg-surface text-ink";
    return (
      <div className="flex flex-col gap-1">
        <input
          ref={(el) => {
            inputs.current.set(key, el);
          }}
          type="text"
          inputMode="decimal"
          enterKeyHint="next"
          autoComplete="off"
          spellCheck={false}
          value={value}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => !touched.has(key) && setTouched((prev) => new Set(prev).add(key))}
          onChange={(e) => update(key, e.target.value)}
          onKeyDown={(e) => onKeyDown(e, item, grade)}
          className={`min-h-11 w-full rounded-lg px-2.5 py-2 text-right text-base tabular-nums shadow-sm ${style}`}
        />
        {error ? (
          <span id={noteId} className="text-xs leading-snug font-semibold text-accent-800">
            {error}
          </span>
        ) : isChanged ? (
          <span id={noteId} className="text-xs font-semibold text-primary-700">
            {removing ? copy.willRemove : copy.changed}
          </span>
        ) : null}
      </div>
    );
  }

  // Short badge on screen; the full reason travels with it for screen readers and on hover.
  const lockBadge = (withReason: boolean) => (
    <span title={copy.locked} className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-bold text-accent-900">
      <PortalIcon name="lock" className="h-3.5 w-3.5" />
      {copy.lockedShort}
      {withReason && <span className="sr-only">. {copy.locked}</span>}
    </span>
  );

  let message = "";
  if (saving) message = copy.saving;
  else if (status.kind === "blocked") message = copy.fixFirst(status.count);
  else if (status.kind === "error") message = status.message;
  else if (status.kind === "done")
    message =
      status.failed === 0
        ? dirty
          ? `${copy.savedAll(status.ok)} ${copy.unsaved(changedKeys.size)}`
          : copy.savedAll(status.ok)
        : status.ok === 0
          ? copy.savedNone(status.failed)
          : copy.savedSome(status.ok, status.failed);
  else message = dirty ? copy.unsaved(changedKeys.size) : copy.noChanges;
  const problem = status.kind === "blocked" || status.kind === "error" || (status.kind === "done" && status.failed > 0);
  const tone = problem ? "text-accent-800" : dirty ? "text-primary-800" : "text-ink-muted";
  const saveDisabled = !dirty || saving;

  const groupRow = (label: string) => (
    <tr>
      <th
        scope="colgroup"
        colSpan={GRADES.length + 1}
        className="border-b border-surface-border bg-primary-50 px-3 py-2 text-left text-xs font-bold tracking-wide text-primary-800 uppercase"
      >
        {/* The cell spans the whole table, so it cannot pin itself; the label inside it can. */}
        <span className="sticky left-3">{label}</span>
      </th>
    </tr>
  );

  const itemHeader = (item: FeeItem) => (
    <th
      scope="row"
      className="sticky left-0 z-10 min-w-40 max-w-48 border-b border-surface-border bg-surface px-3 py-2 text-left align-top"
    >
      <span className={`block font-semibold ${item.is_active ? "text-primary-900" : "text-ink-muted"}`}>{item.name}</span>
      {!item.is_active && <span className="block text-xs font-bold text-ink-muted">{copy.inactive}</span>}
    </th>
  );

  const table = (
    <div className="relative max-h-[70vh] max-w-full overflow-auto rounded-2xl border border-surface-border bg-surface">
      <table aria-labelledby={captionId} className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th scope="col" className="sticky top-0 left-0 z-30 border-b border-surface-border bg-surface-muted px-3 py-3 text-left font-bold text-primary-900">
              {copy.item}
            </th>
            {GRADES.map((g) => (
              <th
                key={g}
                scope="col"
                className={`sticky top-0 z-20 min-w-28 border-b border-surface-border px-2 py-3 text-center align-top font-bold text-primary-900 ${
                  locked.has(g) ? "bg-accent-50" : "bg-surface-muted"
                }`}
              >
                <span className="block whitespace-nowrap">{gradeLabels[g]}</span>
                {locked.has(g) && lockBadge(true)}
                {gradeErrors[g] && <span className="mt-1 block text-left text-xs font-semibold text-accent-800">{gradeErrors[g]}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {compulsory.length > 0 && groupRow(copy.compulsoryGroup)}
          {compulsory.map((item) => (
            <tr key={item.id}>
              {itemHeader(item)}
              {GRADES.map((g) => (
                <td key={g} className={`border-b border-surface-border px-2 py-2 align-top ${locked.has(g) ? "bg-surface-muted" : ""}`}>
                  {renderInput(item, g, copy.cellLabel(item.name, gradeLabels[g]))}
                </td>
              ))}
            </tr>
          ))}
          {optional.length > 0 && groupRow(copy.optionalGroup)}
          {optional.map((item) => (
            <tr key={item.id}>
              {itemHeader(item)}
              {GRADES.map((g) => (
                <td key={g} className={`border-b border-surface-border px-2 py-2 align-top ${locked.has(g) ? "bg-surface-muted" : ""}`}>
                  {renderInput(item, g, copy.cellLabel(item.name, gradeLabels[g]))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {/* Pinned to the bottom of the scroll box, so the totals stay in view while typing. */}
        <tfoot>
          <tr>
            <th
              scope="row"
              className={`sticky left-0 z-30 h-12 border-t-2 border-primary-200 bg-primary-50 px-3 py-1 text-left font-bold text-primary-900 ${optional.length ? "bottom-10" : "bottom-0"}`}
            >
              {copy.compulsoryTotal}
              <span className="block text-xs font-normal text-ink-muted">{copy.perStudent}</span>
            </th>
            {GRADES.map((g) => (
              <td
                key={g}
                className={`sticky z-20 h-12 border-t-2 border-primary-200 bg-primary-50 px-2 py-1 text-right font-bold whitespace-nowrap text-primary-900 tabular-nums ${optional.length ? "bottom-10" : "bottom-0"}`}
              >
                {totals.get(g)!.compulsory ? formatCents(totals.get(g)!.compulsory) : "-"}
              </td>
            ))}
          </tr>
          {optional.length > 0 && (
            <tr>
              <th scope="row" className="sticky bottom-0 left-0 z-30 h-10 bg-surface-muted px-3 py-1 text-left text-xs font-semibold text-ink-muted">
                {copy.optionalTotal}
              </th>
              {GRADES.map((g) => (
                <td key={g} className="sticky bottom-0 z-20 h-10 bg-surface-muted px-2 py-1 text-right text-xs whitespace-nowrap text-ink-muted tabular-nums">
                  {totals.get(g)!.optional ? `+ ${formatCents(totals.get(g)!.optional)}` : "-"}
                </td>
              ))}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );

  // On a phone, grades still to edit come first; locked grades follow as short folded cards,
  // so the bursar is not scrolling past every invoiced grade to reach the work.
  const openGrades = GRADES.filter((g) => !locked.has(g));
  const closedGrades = GRADES.filter((g) => locked.has(g));
  const cardRows = (g: Grade) => (
    <div className="mt-3 space-y-3">
      {ordered.map((item, i) => (
        <div key={item.id}>
          {i === compulsory.length && optional.length > 0 && (
            <p className="mb-2 border-t border-surface-border pt-3 text-xs font-bold tracking-wide text-primary-800 uppercase">{copy.optionalGroup}</p>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] items-start gap-3">
            <span aria-hidden="true" className="pt-2.5 font-semibold text-primary-900">
              {item.name}
              {!item.is_active && <span className="ml-1 text-xs font-bold text-ink-muted">({copy.inactive})</span>}
            </span>
            {renderInput(item, g, copy.cellLabel(item.name, gradeLabels[g]))}
          </div>
        </div>
      ))}
    </div>
  );
  const card = (g: Grade) => {
    const t = totals.get(g)!;
    const isLocked = locked.has(g);
    return (
      <li key={g} className={`rounded-2xl border p-4 ${isLocked ? "border-accent-300 bg-surface-muted" : "border-surface-border bg-surface"}`}>
        <h3 className="flex items-center justify-between gap-2 text-lg font-bold text-primary-900">
          {gradeLabels[g]}
          {isLocked && lockBadge(false)}
        </h3>
        {gradeErrors[g] && <p className="mt-1 text-sm font-semibold text-accent-800">{gradeErrors[g]}</p>}
        {isLocked ? (
          <details className="mt-1">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary-800 underline">{copy.showLockedFees}</summary>
            <p className="mt-1 text-sm font-semibold text-accent-900">{copy.locked}</p>
            {cardRows(g)}
          </details>
        ) : (
          cardRows(g)
        )}
        <p className={`flex items-baseline justify-between gap-3 border-t border-surface-border ${isLocked ? "mt-2 pt-2" : "mt-4 pt-3"}`}>
          <span className="font-bold text-primary-900">{copy.compulsoryTotal}</span>
          <span className="font-bold text-primary-900 tabular-nums">{t.compulsory ? formatCents(t.compulsory) : "-"}</span>
        </p>
        {optional.length > 0 && (
          <p className="mt-1 text-sm text-ink-muted">{t.optionalList.length ? copy.optionalNote(t.optionalList.join(", ")) : copy.optionalNone}</p>
        )}
      </li>
    );
  };

  const cards = (
    <div className="space-y-6">
      {openGrades.length > 0 && (
        <ul aria-labelledby={captionId} className="grid gap-4 md:grid-cols-2">
          {openGrades.map(card)}
        </ul>
      )}
      {closedGrades.length > 0 && (
        <section aria-labelledby={`${captionId}-locked`}>
          <h3 id={`${captionId}-locked`} className="mb-1 flex items-center gap-2 text-lg font-bold text-primary-900">
            <PortalIcon name="lock" className="h-4 w-4" />
            {copy.lockedCardsTitle(closedGrades.length)}
          </h3>
          <p className="mb-3 text-sm text-ink-muted">{copy.locked}</p>
          <ul aria-labelledby={`${captionId}-locked`} className="grid gap-3 md:grid-cols-2">
            {closedGrades.map(card)}
          </ul>
        </section>
      )}
    </div>
  );

  return (
    // noValidate: our own per-cell messages replace the browser's tooltips.
    <form onSubmit={onSubmit} noValidate aria-labelledby={captionId}>
      <h2 id={captionId} className="mb-2 text-2xl font-bold text-primary-900">
        {copy.caption(term.label)}
      </h2>
      <div className="mb-4 space-y-2 text-sm text-ink-muted">
        <p>{copy.howTo}</p>
        {wide && (
          <ul aria-label={copy.keysTitle} className="flex flex-wrap gap-x-4 gap-y-1.5">
            {copy.keys.map(([k, what]) => (
              <li key={k}>
                <kbd className="rounded border border-surface-border bg-surface-muted px-1.5 py-0.5 font-sans text-xs font-bold text-ink">{k}</kbd> {what}
              </li>
            ))}
          </ul>
        )}
      </div>
      {lockedList.length > 0 && (
        <div id={lockedNoteId} role="note" className="mb-4 flex gap-3 rounded-xl border border-accent-300 bg-accent-50 px-4 py-3 text-accent-900">
          <PortalIcon name="lock" className="mt-0.5 h-5 w-5" />
          <p>
            <span className="font-bold">{copy.lockedGrades(lockedList.map((g) => gradeLabels[g]).join(", "))}</span> {copy.locked}
          </p>
        </div>
      )}

      {wide ? table : cards}

      <div className="sticky bottom-0 z-30 mt-4 flex flex-col-reverse gap-3 rounded-xl border border-surface-border bg-surface px-4 py-3 shadow-md sm:flex-row sm:items-center sm:justify-between">
        <p role="status" aria-live="polite" className={`font-semibold ${tone}`}>
          {message}
        </p>
        <button
          ref={saveButton}
          type="submit"
          // aria-disabled (not disabled) so focus stays on the button after saving.
          aria-disabled={saveDisabled}
          className={`min-h-11 rounded-full bg-primary-800 px-8 py-2.5 font-bold text-ink-inverse transition-colors hover:bg-primary-700 motion-reduce:transition-none ${
            saveDisabled ? "cursor-not-allowed opacity-60" : ""
          }`}
        >
          {saving ? copy.saving : copy.save}
        </button>
      </div>
    </form>
  );
}
