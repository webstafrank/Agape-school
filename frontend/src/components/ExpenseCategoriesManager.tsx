"use client";

import { useRef, useState, type FormEvent } from "react";
import { expenseCategories as copy } from "@/content/finance";
import { financeApi, type ExpenseCategory } from "@/lib/api";
import { actionError, fieldMessages } from "@/lib/errors";
import { sortCategories } from "@/lib/expenses";
import { fieldClass, labelClass, panelClass, primaryButton } from "@/lib/styles";
import { EmptyState } from "./EmptyState";

const smallButton =
  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition-colors motion-reduce:transition-none disabled:opacity-60";
const neutral = `${smallButton} border-primary-300 text-primary-800 hover:bg-primary-50`;
const danger = `${smallButton} border-accent-300 text-accent-800 hover:bg-accent-50`;

/** Matches ExpenseCategory.NAME_MAX_LENGTH; the server measures after tidying and says so if it is still too long. */
const NAME_MAX = 80;

/**
 * Expense categories: add, rename, deactivate / reactivate, and delete while a category has
 * never been used (`can_delete`). A used one can only be deactivated: old vouchers keep it.
 * The server's own message (a duplicate name, a name too long after tidying, a delete that
 * lost a race with the first expense) appears under the field or row it is about.
 */
export function ExpenseCategoriesManager({ initial }: { initial: ExpenseCategory[] }) {
  const [items, setItems] = useState(() => sortCategories(initial));
  const [name, setName] = useState("");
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

  const replace = (c: ExpenseCategory) => setItems((prev) => sortCategories(prev.map((i) => (i.id === c.id ? c : i))));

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
      const created = await financeApi.createExpenseCategory({ name: trimmed });
      setItems((prev) => sortCategories([...prev, created]));
      setName("");
      setNotice(copy.added(created.name));
    } catch (err) {
      const fields = fieldMessages(err);
      setAddErrors(Object.keys(fields).length ? fields : { form: actionError(err, copy.failed) });
      nameInput.current?.focus();
    } finally {
      addInFlight.current = false;
      setAdding(false);
    }
  }

  /** Runs one row action; a failure is shown under that row (the server's words when it gave any). */
  async function act(item: ExpenseCategory, run: () => Promise<string>): Promise<boolean> {
    if (busy !== null) return false;
    setBusy(item.id);
    setRowError(null);
    try {
      setNotice(await run());
      return true;
    } catch (err) {
      const fields = fieldMessages(err);
      setRowError({ id: item.id, message: fields.name ?? actionError(err, copy.failed) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function onRename(e: FormEvent, item: ExpenseCategory) {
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
    const ok = await act(item, async () => {
      const updated = await financeApi.updateExpenseCategory(item.id, { name: trimmed });
      replace(updated);
      return copy.renamed(updated.name);
    });
    if (ok) setRenaming(null);
  }

  function toggleActive(item: ExpenseCategory) {
    void act(item, async () => {
      const updated = await financeApi.updateExpenseCategory(item.id, { is_active: !item.is_active });
      replace(updated);
      return item.is_active ? copy.deactivated(updated.name) : copy.reactivated(updated.name);
    });
  }

  function remove(item: ExpenseCategory) {
    if (!window.confirm(copy.removeConfirm(item.name))) return;
    void act(item, async () => {
      await financeApi.deleteExpenseCategory(item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      return copy.removed(item.name);
    });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-labelledby="add-category-title" className={`${panelClass} h-fit`}>
        <h2 id="add-category-title" className="text-2xl font-bold">{copy.addTitle}</h2>
        <form onSubmit={onAdd} noValidate className="mt-4 space-y-5">
          <div>
            <label htmlFor="category-name" className={labelClass}>{copy.name}</label>
            <p id="category-name-hint" className="text-sm text-ink-muted">{copy.nameHint}</p>
            <input
              ref={nameInput}
              id="category-name"
              value={name}
              maxLength={NAME_MAX * 2}
              autoComplete="off"
              onChange={(e) => {
                setName(e.target.value);
                if (addErrors.name) setAddErrors((prev) => ({ ...prev, name: "" }));
              }}
              placeholder={copy.namePlaceholder}
              aria-invalid={addErrors.name ? true : undefined}
              aria-describedby={addErrors.name ? "category-name-hint category-name-error" : "category-name-hint"}
              className={`${fieldClass} min-h-11`}
            />
            {addErrors.name && (
              <p id="category-name-error" className="mt-1 text-sm font-semibold text-accent-800">{addErrors.name}</p>
            )}
          </div>
          {(addErrors.form || addErrors.non_field_errors || addErrors.is_active) && (
            <p role="alert" className="text-sm font-semibold text-accent-800">
              {addErrors.form ?? addErrors.non_field_errors ?? addErrors.is_active}
            </p>
          )}
          <button type="submit" disabled={adding} className={`${primaryButton} min-h-11`}>
            {adding ? copy.adding : copy.add}
          </button>
        </form>
      </section>

      <section aria-labelledby="category-list-title">
        <h2 id="category-list-title" className="text-2xl font-bold">{copy.listTitle}</h2>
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
              const errorId = `category-error-${item.id}`;
              const disabled = busy !== null;
              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border px-4 py-4 ${item.is_active ? "border-surface-border bg-surface" : "border-dashed border-surface-border bg-surface-muted"}`}
                >
                  {isRenaming ? (
                    <form onSubmit={(e) => void onRename(e, item)} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="min-w-0 flex-1">
                        <label htmlFor={`rename-${item.id}`} className={labelClass}>{copy.renameLabel(item.name)}</label>
                        <input
                          id={`rename-${item.id}`}
                          value={newName}
                          maxLength={NAME_MAX * 2}
                          autoComplete="off"
                          autoFocus
                          onChange={(e) => setNewName(e.target.value)}
                          onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? errorId : undefined}
                          className={`${fieldClass} min-h-11`}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="submit" disabled={disabled} className={neutral}>{copy.saveName}</button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenaming(null);
                            setRowError(null);
                          }}
                          className={neutral}
                        >
                          {copy.cancel}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className={`text-lg font-bold break-words ${item.is_active ? "text-primary-900" : "text-ink-muted"}`}>{item.name}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-ink-muted" data-testid={`usage-${item.id}`}>{copy.usage(item.expense_count)}</span>
                          {!item.is_active && (
                            <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold text-ink-muted ring-1 ring-surface-border">
                              {copy.badgeInactive}
                            </span>
                          )}
                        </p>
                        {!item.is_active && <p className="mt-1 text-sm text-ink-muted">{copy.inactiveNote}</p>}
                        {!item.can_delete && item.is_active && <p className="mt-1 text-sm text-ink-muted">{copy.inUseNote}</p>}
                      </div>
                      <div role="group" aria-label={copy.actionsFor(item.name)} className="flex flex-wrap gap-2 sm:shrink-0">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setRenaming(item.id);
                            setNewName(item.name);
                            setRowError(null);
                          }}
                          aria-label={`${copy.rename} ${item.name}`}
                          className={neutral}
                        >
                          {copy.rename}
                        </button>
                        <button type="button" disabled={disabled} onClick={() => toggleActive(item)} aria-label={`${item.is_active ? copy.deactivate : copy.reactivate} ${item.name}`} className={neutral}>
                          {item.is_active ? copy.deactivate : copy.reactivate}
                        </button>
                        {item.can_delete && (
                          <button type="button" disabled={disabled} onClick={() => remove(item)} aria-label={`${copy.remove} ${item.name}`} className={danger}>
                            {copy.remove}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {error && (
                    <p id={errorId} role="alert" className="mt-2 text-sm font-semibold text-accent-800">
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
