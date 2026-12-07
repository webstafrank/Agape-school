"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { expenseForm as copy, methodLabels, moneyProblems } from "@/content/finance";
import { financeApi, type Expense, type ExpenseCategory, type ExpenseMethod } from "@/lib/api";
import { actionError } from "@/lib/errors";
import {
  checkExpense,
  DESCRIPTION_MAX_LENGTH,
  EARLIEST_DAY,
  EXPENSE_FIELD_ORDER,
  EXPENSE_METHODS,
  RECEIPT_URL_MAX_LENGTH,
  type ExpenseField,
  type ExpenseFormValues,
  type ExpenseProblem,
} from "@/lib/expenses";
import { amountInWords, formatCents, parseMoney } from "@/lib/money";
import { classifyRecordError, newIdempotencyKey, referenceRequired, schoolToday } from "@/lib/payments";
import { fieldClass, labelClass } from "@/lib/styles";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";

type Errors = Partial<Record<ExpenseField, string>>;

/** What to say under a field for a problem found before sending. */
function problemText(p: ExpenseProblem, method: ExpenseMethod): string {
  if (p.kind === "money") return moneyProblems[p.problem];
  switch (`${p.field}:${p.kind}`) {
    case "category:required": return copy.categoryRequired;
    case "amount:required": return copy.amountRequired;
    case "payee:required": return copy.payeeRequired;
    case "payee:tooLong": return copy.payeeTooLong;
    case "reference:required": return copy.referenceRequired[method];
    case "reference:mpesaFormat": return copy.mpesaFormat;
    case "reference:tooLong": return copy.referenceTooLong;
    case "paid_on:required": return copy.paidOnRequired;
    case "paid_on:future": return copy.paidOnFuture;
    case "paid_on:tooEarly": return copy.paidOnTooEarly;
    case "description:required": return copy.descriptionRequired;
    case "description:tooLong": return copy.descriptionTooLong;
    case "receipt_url:tooLong": return copy.receiptUrlTooLong;
    default: return copy.receiptUrlFormat;
  }
}

const IDS: Record<ExpenseField, string> = {
  category: "expense-category",
  amount: "expense-amount",
  payee: "expense-payee",
  method: "expense-method",
  reference: "expense-reference",
  paid_on: "expense-date",
  description: "expense-description",
  receipt_url: "expense-receipt",
};

/** Form keys to the API field each one is checked as. */
const FIELD_OF: Record<keyof ExpenseFormValues, ExpenseField> = {
  category: "category", amount: "amount", method: "method", reference: "reference",
  paidOn: "paid_on", payee: "payee", description: "description", receiptUrl: "receipt_url",
};

/**
 * Records one expense and issues its payment voucher. Checked before sending (category,
 * amount, payee, reference per method, date, description, receipt link) and again by the
 * server, whose messages land under the field they are about. One Idempotency-Key per
 * expense, exactly as for payments: a retry after a lost answer reuses it, so a voucher is
 * never issued twice; it is renewed after a success and when the server says its voucher was
 * voided (409). Calls `onRecorded` with the voucher. Nothing typed is remembered anywhere.
 */
export function ExpenseForm({
  categories,
  onRecorded,
}: {
  categories: ExpenseCategory[];
  onRecorded: (expense: Expense) => void;
}) {
  const [today] = useState(() => schoolToday());
  const [v, setV] = useState<ExpenseFormValues>({
    category: "",
    amount: "",
    method: "cash",
    reference: "",
    paidOn: today,
    payee: "",
    description: "",
    receiptUrl: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [keyUsed, setKeyUsed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const key = useRef(newIdempotencyKey());
  const inFlight = useRef(false);
  const refs = useRef<Partial<Record<ExpenseField, HTMLElement | null>>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const active = categories.filter((c) => c.is_active);

  useUnsavedGuard(
    !done && [v.amount, v.payee, v.reference, v.description, v.receiptUrl].some((s) => s.trim() !== ""),
  );

  const set = <K extends keyof ExpenseFormValues>(k: K, value: ExpenseFormValues[K]) => {
    setV((prev) => ({ ...prev, [k]: value }));
    // An edit answers the message about that field; leave the others in place.
    const field = FIELD_OF[k];
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  function focusFirst(found: Errors) {
    const first = EXPENSE_FIELD_ORDER.find((f) => found[f]);
    if (first) refs.current[first]?.focus();
    else summaryRef.current?.focus();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Set synchronously: a double click can't start a second request before React re-renders.
    if (inFlight.current) return;
    setFormError("");
    const { problems, input } = checkExpense(v, schoolToday());
    if (!input) {
      const found: Errors = {};
      for (const p of problems) found[p.field] ??= problemText(p, v.method);
      setErrors(found);
      focusFirst(found);
      return;
    }
    setErrors({});
    setKeyUsed(false);
    inFlight.current = true;
    setSaving(true);
    try {
      const expense = await financeApi.recordExpense(input, key.current);
      // This key now belongs to that voucher; any later expense from this form gets a new one.
      key.current = newIdempotencyKey();
      setDone(true);
      onRecorded(expense);
    } catch (err) {
      const problem = classifyRecordError(err, EXPENSE_FIELD_ORDER, "voucher_number");
      if (problem.kind === "fields") {
        setErrors(problem.fields);
        setFormError(problem.form);
        // Nothing was saved; the key is still unused, so keeping it is safe.
        requestAnimationFrame(() => focusFirst(problem.fields));
      } else if (problem.kind === "keyUsed") {
        setKeyUsed(true);
        setFormError(copy.keyUsed);
        requestAnimationFrame(() => summaryRef.current?.focus());
      } else if (problem.kind === "keyVoided") {
        key.current = newIdempotencyKey();
        setFormError(copy.keyVoided(problem.number));
        requestAnimationFrame(() => summaryRef.current?.focus());
      } else if (problem.kind === "unknown") {
        // Maybe saved, maybe not: keep the key so pressing Record again can't make a second voucher.
        setFormError(copy.unknown);
        requestAnimationFrame(() => summaryRef.current?.focus());
      } else {
        setFormError(actionError(err, copy.failed));
        requestAnimationFrame(() => summaryRef.current?.focus());
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const amount = parseMoney(v.amount);
  const amountCents = amount.ok && !amount.empty ? amount.cents : null;
  const errorCount = Object.values(errors).filter(Boolean).length;

  const describedBy = (field: ExpenseField, ...hints: (string | undefined)[]) =>
    [...hints, errors[field] ? `${IDS[field]}-error` : ""].filter(Boolean).join(" ") || undefined;
  const fieldError = (field: ExpenseField) =>
    errors[field] ? (
      <p id={`${IDS[field]}-error`} className="mt-1 text-sm font-semibold break-words text-accent-800">
        {errors[field]}
      </p>
    ) : null;

  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby="expense-form-title" className="space-y-5">
      <h2 id="expense-form-title" className="text-xl font-bold text-primary-900">{copy.title}</h2>

      <div
        ref={summaryRef}
        tabIndex={-1}
        role="alert"
        className={formError || errorCount > 1 ? "rounded-xl border-2 border-accent-300 bg-accent-50 p-4 text-accent-900 outline-none focus-visible:ring-2 focus-visible:ring-accent-700" : "sr-only"}
      >
        {errorCount > 1 && <p className="font-semibold">{copy.fixErrors(errorCount)}</p>}
        {formError && <p className="font-semibold break-words">{formError}</p>}
        {keyUsed && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/portal/bursar/expenses?from=${today}`}
              className="inline-flex min-h-11 items-center rounded-full border border-primary-300 bg-surface px-4 font-bold text-primary-800 hover:bg-primary-50"
            >
              {copy.checkExpenses}
            </Link>
            <button
              type="button"
              onClick={() => {
                key.current = newIdempotencyKey();
                setKeyUsed(false);
                setFormError("");
              }}
              className="min-h-11 rounded-full border border-accent-300 bg-surface px-4 font-bold text-accent-800 hover:bg-accent-50"
            >
              {copy.recordAsNew}
            </button>
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <label htmlFor={IDS.category} className={labelClass}>{copy.category}</label>
          <Link href="/portal/bursar/expenses/categories" className="inline-flex min-h-11 items-center text-sm font-bold text-primary-800 underline">
            {copy.manageCategories}
          </Link>
        </div>
        <p id={`${IDS.category}-hint`} className="text-sm text-ink-muted">{copy.categoryHint}</p>
        <select
          ref={(el) => {
            refs.current.category = el;
          }}
          id={IDS.category}
          value={v.category}
          onChange={(e) => set("category", e.target.value)}
          aria-invalid={errors.category ? true : undefined}
          aria-describedby={describedBy("category", `${IDS.category}-hint`)}
          className={`${fieldClass} min-h-11 sm:max-w-md`}
        >
          <option value="">{copy.categoryPick}</option>
          {active.map((c) => (
            <option key={c.id} value={String(c.id)}>{c.name}</option>
          ))}
        </select>
        {fieldError("category")}
      </div>

      <div>
        <label htmlFor={IDS.amount} className={labelClass}>{copy.amount}</label>
        <input
          ref={(el) => {
            refs.current.amount = el;
          }}
          id={IDS.amount}
          inputMode="decimal"
          autoComplete="off"
          value={v.amount}
          onChange={(e) => set("amount", e.target.value)}
          aria-invalid={errors.amount ? true : undefined}
          aria-describedby={describedBy("amount", amountCents !== null ? `${IDS.amount}-words` : undefined)}
          className={`${fieldClass} min-h-12 text-right text-2xl font-bold tabular-nums sm:max-w-xs`}
        />
        {fieldError("amount")}
        {/* Always in the page (empty when there is nothing to say), so a screen reader is
            already watching it when the words first appear. */}
        <p id={`${IDS.amount}-words`} aria-live="polite" className={amountCents !== null ? "mt-2 text-sm text-primary-900" : "sr-only"} data-testid="expense-words">
          {amountCents !== null && (
            <>
              <span className="font-bold">{copy.inWords}: </span>
              {amountInWords(amountCents)}
            </>
          )}
        </p>
      </div>

      <div>
        <label htmlFor={IDS.payee} className={labelClass}>{copy.payee}</label>
        <p id={`${IDS.payee}-hint`} className="text-sm text-ink-muted">{copy.payeeHint}</p>
        <input
          ref={(el) => {
            refs.current.payee = el;
          }}
          id={IDS.payee}
          autoComplete="off"
          maxLength={400}
          value={v.payee}
          placeholder={copy.payeePlaceholder}
          onChange={(e) => set("payee", e.target.value)}
          aria-invalid={errors.payee ? true : undefined}
          aria-describedby={describedBy("payee", `${IDS.payee}-hint`)}
          className={`${fieldClass} min-h-11 sm:max-w-md`}
        />
        {fieldError("payee")}
      </div>

      <fieldset>
        <legend className={labelClass}>{copy.method}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {EXPENSE_METHODS.map((m) => (
            <label
              key={m}
              className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3 py-2.5 ${v.method === m ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface"}`}
            >
              <input
                type="radio"
                name="expense-method"
                value={m}
                ref={(el) => {
                  // A server message about the method focuses the chosen option.
                  if (v.method === m) refs.current.method = el;
                }}
                checked={v.method === m}
                onChange={() => {
                  set("method", m);
                  setErrors((prev) => ({ ...prev, reference: undefined }));
                }}
                aria-describedby={errors.method ? `${IDS.method}-error` : undefined}
                className="mt-1 h-5 w-5 shrink-0 accent-primary-700"
              />
              <span>
                <span className="block font-bold text-primary-900">{methodLabels[m]}</span>
                <span className="block text-sm text-ink-muted">{copy.methodHelp[m]}</span>
              </span>
            </label>
          ))}
        </div>
        {fieldError("method")}
      </fieldset>

      <div>
        <label htmlFor={IDS.reference} className={labelClass}>{copy.reference[v.method]}</label>
        <p id={`${IDS.reference}-hint`} className="text-sm text-ink-muted">{copy.referenceHint[v.method]}</p>
        <input
          ref={(el) => {
            refs.current.reference = el;
          }}
          id={IDS.reference}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize={v.method === "mpesa" ? "characters" : "off"}
          maxLength={200}
          required={referenceRequired(v.method)}
          value={v.reference}
          onChange={(e) => set("reference", e.target.value)}
          aria-invalid={errors.reference ? true : undefined}
          aria-describedby={describedBy("reference", `${IDS.reference}-hint`)}
          className={`${fieldClass} min-h-11 sm:max-w-md ${v.method === "mpesa" ? "font-mono uppercase" : ""}`}
        />
        {fieldError("reference")}
      </div>

      <div>
        <label htmlFor={IDS.paid_on} className={labelClass}>{copy.paidOn}</label>
        <p id={`${IDS.paid_on}-hint`} className="text-sm text-ink-muted">{copy.paidOnHint}</p>
        <input
          ref={(el) => {
            refs.current.paid_on = el;
          }}
          id={IDS.paid_on}
          type="date"
          min={EARLIEST_DAY}
          max={today}
          value={v.paidOn}
          onChange={(e) => set("paidOn", e.target.value)}
          aria-invalid={errors.paid_on ? true : undefined}
          aria-describedby={describedBy("paid_on", `${IDS.paid_on}-hint`)}
          className={`${fieldClass} min-h-11 sm:max-w-xs`}
        />
        {fieldError("paid_on")}
      </div>

      <div>
        <label htmlFor={IDS.description} className={labelClass}>{copy.description}</label>
        <p id={`${IDS.description}-hint`} className="text-sm text-ink-muted">{copy.descriptionHint}</p>
        <textarea
          ref={(el) => {
            refs.current.description = el;
          }}
          id={IDS.description}
          rows={4}
          maxLength={DESCRIPTION_MAX_LENGTH}
          value={v.description}
          onChange={(e) => set("description", e.target.value)}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describedBy("description", `${IDS.description}-hint`, `${IDS.description}-count`)}
          className={fieldClass}
        />
        <p id={`${IDS.description}-count`} className="mt-1 text-right text-xs text-ink-muted">{copy.descriptionCount(v.description.length)}</p>
        {fieldError("description")}
      </div>

      <div>
        <label htmlFor={IDS.receipt_url} className={labelClass}>{copy.receiptUrl}</label>
        <p id={`${IDS.receipt_url}-hint`} className="text-sm text-ink-muted">{copy.receiptUrlHint}</p>
        <input
          ref={(el) => {
            refs.current.receipt_url = el;
          }}
          id={IDS.receipt_url}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={RECEIPT_URL_MAX_LENGTH * 2}
          placeholder={copy.receiptUrlPlaceholder}
          value={v.receiptUrl}
          onChange={(e) => set("receiptUrl", e.target.value)}
          aria-invalid={errors.receipt_url ? true : undefined}
          aria-describedby={describedBy("receipt_url", `${IDS.receipt_url}-hint`)}
          className={`${fieldClass} min-h-11`}
        />
        {fieldError("receipt_url")}
      </div>

      <button
        type="submit"
        disabled={saving}
        className="min-h-12 w-full rounded-full bg-primary-800 px-6 py-3 text-lg font-bold text-ink-inverse hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
      >
        {saving ? copy.saving : copy.submit(amountCents !== null ? formatCents(amountCents) : "")}
      </button>
    </form>
  );
}
