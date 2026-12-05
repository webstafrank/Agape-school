"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { methodLabels, moneyProblems, paymentForm as copy } from "@/content/finance";
import { financeApi, type Payment, type PaymentMethod } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { formatCents, parseMoney, type Cents } from "@/lib/money";
import {
  checkPayment,
  classifyPaymentError,
  creditPreview,
  FIELD_ORDER,
  newIdempotencyKey,
  PAYMENT_METHODS,
  referenceRequired,
  schoolToday,
  SPLITTABLE,
  type PaymentField,
  type PaymentFormValues,
  type PaymentProblem,
} from "@/lib/payments";
import { fieldClass, labelClass } from "@/lib/styles";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";

type Errors = Partial<Record<PaymentField, string>>;

/** What to say under a field for a problem found before sending. */
function problemText(p: PaymentProblem, method: PaymentMethod): string {
  if (p.kind === "money") return moneyProblems[p.problem];
  switch (`${p.field}:${p.kind}`) {
    case "amount:required": return copy.amountRequired;
    case "transaction_total:required": return copy.transactionTotalRequired;
    case "transaction_total:belowAmount": return copy.transactionTotalBelow;
    case "reference:required": return copy.referenceRequired[method];
    case "reference:mpesaFormat": return copy.mpesaFormat;
    case "reference:tooLong": return copy.referenceTooLong;
    case "paid_on:required": return copy.paidOnRequired;
    default: return copy.paidOnFuture;
  }
}

/**
 * Records one payment for one student. Checked before sending (amount, reference per method,
 * date, split total) and again by the server, whose messages land under the field they are
 * about. One Idempotency-Key per payment: a retry after a lost answer reuses it, so a payment
 * is never recorded twice. `balance` (owed > 0, credit < 0, null if unknown) drives the
 * "this much becomes credit" note. Calls `onRecorded` with the receipt.
 */
export function PaymentForm({
  student,
  balance,
  onRecorded,
}: {
  student: number;
  balance: Cents | null;
  onRecorded: (payment: Payment) => void;
}) {
  const [today] = useState(() => schoolToday());
  const [v, setV] = useState<PaymentFormValues>({
    amount: "",
    method: "cash",
    reference: "",
    paidOn: today,
    note: "",
    split: false,
    transactionTotal: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [keyUsed, setKeyUsed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const key = useRef(newIdempotencyKey());
  const inFlight = useRef(false);
  const refs = useRef<Partial<Record<PaymentField, HTMLElement | null>>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  useUnsavedGuard(!done && (v.amount.trim() !== "" || v.reference.trim() !== "" || v.note.trim() !== ""));

  const set = <K extends keyof PaymentFormValues>(k: K, value: PaymentFormValues[K]) => {
    setV((prev) => ({ ...prev, [k]: value }));
    // An edit answers the message about that field; leave the others in place.
    const field = ({ paidOn: "paid_on", transactionTotal: "transaction_total", split: "transaction_total" } as Record<string, PaymentField>)[k] ?? (k as PaymentField);
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  function focusFirst(found: Errors) {
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) refs.current[first]?.focus();
    else summaryRef.current?.focus();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    setFormError("");
    const { problems, input } = checkPayment(student, v, schoolToday());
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
      const payment = await financeApi.recordPayment(input, key.current);
      setDone(true);
      onRecorded(payment);
    } catch (err) {
      const problem = classifyPaymentError(err);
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
        setFormError(copy.keyVoided(problem.receiptNumber));
        requestAnimationFrame(() => summaryRef.current?.focus());
      } else if (problem.kind === "unknown") {
        // Maybe saved, maybe not: keep the key so pressing Record again can't make a second receipt.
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
  const preview = amountCents !== null && balance !== null ? creditPreview(amountCents, balance) : null;
  const canSplit = SPLITTABLE.has(v.method);
  const errorCount = Object.values(errors).filter(Boolean).length;

  const describedBy = (field: PaymentField, hint?: string) =>
    [hint, errors[field] ? `${field}-error` : ""].filter(Boolean).join(" ") || undefined;
  const fieldError = (field: PaymentField) =>
    errors[field] ? (
      <p id={`${field}-error`} className="mt-1 text-sm font-semibold text-accent-800">
        {errors[field]}
      </p>
    ) : null;

  return (
    <form onSubmit={onSubmit} noValidate aria-labelledby="payment-form-title" className="space-y-5">
      <h2 id="payment-form-title" className="text-xl font-bold text-primary-900">{copy.title}</h2>

      <div
        ref={summaryRef}
        tabIndex={-1}
        role="alert"
        className={formError || errorCount > 1 ? "rounded-xl border-2 border-accent-300 bg-accent-50 p-4 text-accent-900 outline-none focus-visible:ring-2 focus-visible:ring-accent-700" : "sr-only"}
      >
        {errorCount > 1 && <p className="font-semibold">{copy.fixErrors(errorCount)}</p>}
        {formError && <p className="font-semibold">{formError}</p>}
        {keyUsed && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/portal/bursar/payments?from=${today}&student=${student}`}
              className="inline-flex min-h-11 items-center rounded-full border border-primary-300 bg-surface px-4 font-bold text-primary-800 hover:bg-primary-50"
            >
              {copy.checkPayments}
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
        <label htmlFor="payment-amount" className={labelClass}>{copy.amount}</label>
        <input
          ref={(el) => {
            refs.current.amount = el;
          }}
          id="payment-amount"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          value={v.amount}
          onChange={(e) => set("amount", e.target.value)}
          aria-invalid={errors.amount ? true : undefined}
          aria-describedby={describedBy("amount", preview ? "payment-preview" : undefined)}
          className={`${fieldClass} min-h-12 text-right text-2xl font-bold tabular-nums sm:max-w-xs`}
        />
        {fieldError("amount")}
        {/* Always in the page (empty when there is nothing to say), so a screen reader is
            already watching it when the first preview appears. */}
        <p id="payment-preview" aria-live="polite" className={preview ? "mt-2 text-sm text-primary-900" : "sr-only"}>
          {preview && preview.pays > 0 && copy.pays(formatCents(preview.pays))}{" "}
          {preview && preview.credit > 0 && (
            <strong className="font-bold text-accent-900">
              {preview.pays > 0 ? copy.credit(formatCents(preview.credit)) : copy.allCredit(formatCents(preview.credit))}
            </strong>
          )}
        </p>
      </div>

      <fieldset>
        <legend className={labelClass}>{copy.method}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {PAYMENT_METHODS.map((m) => (
            <label
              key={m}
              className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3 py-2.5 ${v.method === m ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface"}`}
            >
              <input
                type="radio"
                name="payment-method"
                value={m}
                ref={(el) => {
                  // A server message about the method focuses the chosen option.
                  if (v.method === m) refs.current.method = el;
                }}
                checked={v.method === m}
                onChange={() => {
                  set("method", m);
                  setErrors((prev) => ({ ...prev, reference: undefined, transaction_total: undefined }));
                }}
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
        <label htmlFor="payment-reference" className={labelClass}>{copy.reference[v.method]}</label>
        <p id="payment-reference-hint" className="text-sm text-ink-muted">{copy.referenceHint[v.method]}</p>
        <input
          ref={(el) => {
            refs.current.reference = el;
          }}
          id="payment-reference"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize={v.method === "mpesa" ? "characters" : "off"}
          maxLength={200}
          required={referenceRequired(v.method)}
          value={v.reference}
          onChange={(e) => set("reference", e.target.value)}
          aria-invalid={errors.reference ? true : undefined}
          aria-describedby={describedBy("reference", "payment-reference-hint")}
          className={`${fieldClass} min-h-11 sm:max-w-md ${v.method === "mpesa" ? "font-mono uppercase" : ""}`}
        />
        {fieldError("reference")}
      </div>

      {canSplit && (
        <div className="rounded-xl bg-surface-muted p-4">
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={v.split}
              onChange={(e) => set("split", e.target.checked)}
              aria-describedby="payment-split-help"
              className="mt-1 h-5 w-5 shrink-0 accent-primary-700"
            />
            <span className="font-bold text-primary-900">{copy.split}</span>
          </label>
          <p id="payment-split-help" className="mt-1 text-sm text-ink-muted sm:pl-8">{copy.splitHelp}</p>
          {v.split && (
            <div className="mt-3 sm:pl-8">
              <label htmlFor="payment-total" className={labelClass}>{copy.transactionTotal}</label>
              <p id="payment-total-hint" className="text-sm text-ink-muted">{copy.transactionTotalHint}</p>
              <input
                ref={(el) => {
                  refs.current.transaction_total = el;
                }}
                id="payment-total"
                inputMode="decimal"
                autoComplete="off"
                value={v.transactionTotal}
                onChange={(e) => set("transactionTotal", e.target.value)}
                aria-invalid={errors.transaction_total ? true : undefined}
                aria-describedby={describedBy("transaction_total", "payment-total-hint")}
                className={`${fieldClass} min-h-11 text-right tabular-nums sm:max-w-xs`}
              />
              {fieldError("transaction_total")}
            </div>
          )}
          {!v.split && fieldError("transaction_total")}
        </div>
      )}

      <div>
        <label htmlFor="payment-date" className={labelClass}>{copy.paidOn}</label>
        <p id="payment-date-hint" className="text-sm text-ink-muted">{copy.paidOnHint}</p>
        <input
          ref={(el) => {
            refs.current.paid_on = el;
          }}
          id="payment-date"
          type="date"
          max={today}
          value={v.paidOn}
          onChange={(e) => set("paidOn", e.target.value)}
          aria-invalid={errors.paid_on ? true : undefined}
          aria-describedby={describedBy("paid_on", "payment-date-hint")}
          className={`${fieldClass} min-h-11 sm:max-w-xs`}
        />
        {fieldError("paid_on")}
      </div>

      <div>
        <label htmlFor="payment-note" className={labelClass}>{copy.note}</label>
        <p id="payment-note-hint" className="text-sm text-ink-muted">{copy.noteHint}</p>
        <textarea
          ref={(el) => {
            refs.current.note = el;
          }}
          id="payment-note"
          rows={2}
          maxLength={300}
          value={v.note}
          onChange={(e) => set("note", e.target.value)}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describedBy("note", "payment-note-hint")}
          className={fieldClass}
        />
        {fieldError("note")}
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
