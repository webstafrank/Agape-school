"use client";

import { useRef, useState, type FormEvent } from "react";
import { feeItems as copy } from "@/content/finance";
import { ApiError, financeApi, type FeeItem } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { sortItems } from "@/lib/finance";
import { fieldClass, labelClass, panelClass, primaryButton } from "@/lib/styles";
import { EmptyState } from "./EmptyState";

const smallButton =
  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition-colors motion-reduce:transition-none disabled:opacity-60";
const neutral = `${smallButton} border-primary-300 text-primary-800 hover:bg-primary-50`;
const danger = `${smallButton} border-accent-300 text-accent-800 hover:bg-accent-50`;

/** Field-keyed messages from a 400, e.g. { name: "A fee item called ... already exists." }. */
function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.data || typeof err.data !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(err.data as Record<string, unknown>)) {
    const msg = [v].flat().filter((m): m is string => typeof m === "string").join(" ");
    if (msg) out[k] = msg;
  }
  return out;
}

/**
 * Fee items: add (name + who pays), rename, deactivate / reactivate, and delete
 * while an item has never been used. `onChanged` lets the page refresh its setup steps.
 */
export function FeeItemsManager({ initial, onChanged }: { initial: FeeItem[]; onChanged?: () => void }) {
  const [items, setItems] = useState(() => sortItems(initial));
  const [name, setName] = useState("");
  const [optional, setOptional] = useState(false);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [renaming, setRenaming] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  // Set synchronously, so no second create can start before React re-renders with `adding`.
  const addInFlight = useRef(false);

  function replace(item: FeeItem) {
    setItems((prev) => sortItems(prev.map((i) => (i.id === item.id ? item : i))));
    onChanged?.();
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    if (addInFlight.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setAddErrors({ name: copy.nameRequired });
      nameInput.current?.focus();
      return;
    }
    addInFlight.current = true;
    setAdding(true);
    setAddErrors({});
    try {
      const item = await financeApi.createFeeItem({ name: trimmed, is_optional: optional });
      setItems((prev) => sortItems([...prev, item]));
      setName("");
      setOptional(false);
      setNotice(copy.added(item.name));
      onChanged?.();
    } catch (err) {
      const fields = fieldErrors(err);
      setAddErrors(Object.keys(fields).length ? fields : { form: actionError(err, copy.failed) });
      nameInput.current?.focus();
    } finally {
      addInFlight.current = false;
      setAdding(false);
    }
  }

  async function act(item: FeeItem, run: () => Promise<FeeItem | null>, done: (result: FeeItem | null) => string) {
    if (busy !== null) return;
    setBusy(item.id);
    setRowError(null);
    try {
      const result = await run();
      setNotice(done(result));
      return true;
    } catch (err) {
      setRowError({ id: item.id, message: actionError(err, copy.failed) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function onRename(e: FormEvent, item: FeeItem) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setRowError({ id: item.id, message: copy.nameRequired });
      return;
    }
    if (trimmed === item.name) {
      setRenaming(null);
      return;
    }
    const ok = await act(
      item,
      async () => {
        const updated = await financeApi.updateFeeItem(item.id, { name: trimmed });
        replace(updated);
        return updated;
      },
      (r) => copy.renamed(r?.name ?? trimmed),
    );
    if (ok) setRenaming(null);
  }

  function toggleActive(item: FeeItem) {
    void act(
      item,
      async () => {
        const updated = await financeApi.updateFeeItem(item.id, { is_active: !item.is_active });
        replace(updated);
        return updated;
      },
      () => (item.is_active ? copy.deactivated(item.name) : copy.reactivated(item.name)),
    );
  }

  function remove(item: FeeItem) {
    if (!window.confirm(copy.removeConfirm(item.name))) return;
    void act(
      item,
      async () => {
        await financeApi.deleteFeeItem(item.id);
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        onChanged?.();
        return null;
      },
      () => copy.removed(item.name),
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-labelledby="add-item-title" className={`${panelClass} h-fit`}>
        <h2 id="add-item-title" className="text-2xl font-bold">{copy.addTitle}</h2>
        <form onSubmit={onAdd} noValidate className="mt-4 space-y-5">
          <div>
            <label htmlFor="item-name" className={labelClass}>{copy.name}</label>
            <input
              ref={nameInput}
              id="item-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder={copy.namePlaceholder}
              aria-invalid={addErrors.name ? true : undefined}
              aria-describedby={addErrors.name ? "item-name-error" : undefined}
              className={`${fieldClass} min-h-11`}
            />
            {addErrors.name && (
              <p id="item-name-error" className="mt-1 text-sm font-semibold text-accent-800">{addErrors.name}</p>
            )}
          </div>
          <fieldset>
            <legend className={labelClass}>{copy.kindLegend}</legend>
            <div className="mt-2 space-y-2">
              {([false, true] as const).map((opt) => (
                <label
                  key={String(opt)}
                  className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3 py-2.5 ${
                    optional === opt ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface"
                  }`}
                >
                  <input
                    type="radio"
                    name="item-kind"
                    checked={optional === opt}
                    onChange={() => setOptional(opt)}
                    className="mt-1 h-5 w-5 shrink-0 accent-primary-700"
                  />
                  <span>
                    <span className="block font-bold text-primary-900">{opt ? copy.optional : copy.compulsory}</span>
                    <span className="block text-sm text-ink-muted">{opt ? copy.optionalHint : copy.compulsoryHint}</span>
                  </span>
                </label>
              ))}
            </div>
            {addErrors.is_optional && <p className="mt-1 text-sm font-semibold text-accent-800">{addErrors.is_optional}</p>}
          </fieldset>
          {(addErrors.form || addErrors.non_field_errors) && (
            <p role="alert" className="text-sm font-semibold text-accent-800">{addErrors.form ?? addErrors.non_field_errors}</p>
          )}
          <button type="submit" disabled={adding} className={`${primaryButton} min-h-11`}>
            {adding ? copy.adding : copy.add}
          </button>
        </form>
      </section>

      <section aria-labelledby="item-list-title">
        <h2 id="item-list-title" className="text-2xl font-bold">{copy.listTitle}</h2>
        <p role="status" aria-live="polite" className="mt-2 min-h-6 text-sm font-semibold text-primary-800">{notice}</p>
        {items.length === 0 ? (
          <div className="mt-2">
            <EmptyState>{copy.empty}</EmptyState>
          </div>
        ) : (
          <ul className="mt-2 space-y-3">
            {items.map((item) => {
              const isRenaming = renaming === item.id;
              const error = rowError?.id === item.id ? rowError.message : null;
              const disabled = busy !== null;
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border px-4 py-4 ${item.is_active ? "border-surface-border bg-surface" : "border-dashed border-surface-border bg-surface-muted"}`}
                >
                  {isRenaming ? (
                    <form onSubmit={(e) => void onRename(e, item)} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <label htmlFor={`rename-${item.id}`} className={labelClass}>{copy.renameLabel(item.name)}</label>
                        <input
                          id={`rename-${item.id}`}
                          value={newName}
                          maxLength={80}
                          autoFocus
                          onChange={(e) => setNewName(e.target.value)}
                          onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? `item-error-${item.id}` : undefined}
                          className={`${fieldClass} min-h-11`}
                        />
                      </div>
                      <div className="flex gap-2">
                        <button type="submit" disabled={disabled} className={neutral}>{copy.saveName}</button>
                        <button type="button" onClick={() => setRenaming(null)} className={neutral}>{copy.cancel}</button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className={`text-lg font-bold ${item.is_active ? "text-primary-900" : "text-ink-muted"}`}>{item.name}</p>
                        <p className="mt-1 flex flex-wrap gap-2 text-xs font-bold">
                          <span className={`rounded-full px-2.5 py-1 ${item.is_optional ? "bg-accent-100 text-accent-900" : "bg-primary-100 text-primary-900"}`}>
                            {item.is_optional ? copy.badgeOptional : copy.badgeCompulsory}
                          </span>
                          {!item.is_active && <span className="rounded-full bg-surface px-2.5 py-1 text-ink-muted ring-1 ring-surface-border">{copy.badgeInactive}</span>}
                        </p>
                        {!item.is_active && <p className="mt-1 text-sm text-ink-muted">{copy.inactiveNote}</p>}
                        {item.in_use && item.is_active && <p className="mt-1 text-sm text-ink-muted">{copy.inUseNote}</p>}
                      </div>
                      <div role="group" aria-label={copy.actionsFor(item.name)} className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setRenaming(item.id);
                            setNewName(item.name);
                            setRowError(null);
                          }}
                          className={neutral}
                        >
                          {copy.rename}<span className="sr-only"> {item.name}</span>
                        </button>
                        <button type="button" disabled={disabled} onClick={() => toggleActive(item)} className={neutral}>
                          {item.is_active ? copy.deactivate : copy.reactivate}<span className="sr-only"> {item.name}</span>
                        </button>
                        {!item.in_use && (
                          <button type="button" disabled={disabled} onClick={() => remove(item)} className={danger}>
                            {copy.remove}<span className="sr-only"> {item.name}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {error && (
                    <p id={`item-error-${item.id}`} role="alert" className="mt-2 text-sm font-semibold text-accent-800">
                      {error}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
