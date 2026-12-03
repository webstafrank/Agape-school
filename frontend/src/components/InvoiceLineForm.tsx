"use client";

import { useRef, useState, type FormEvent } from "react";
import { invoiceDetail as copy, moneyProblems } from "@/content/finance";
import { ApiError, financeApi, type FeeItem, type Invoice, type InvoiceLineKind } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { sortItems } from "@/lib/finance";
import { parseMoney } from "@/lib/money";
import { fieldClass, labelClass } from "@/lib/styles";

type Errors = Partial<Record<"description" | "amount" | "fee_item" | "kind" | "form", string>>;

function serverErrors(err: unknown, fallback: string): Errors {
  if (err instanceof ApiError && err.status === 400 && err.data && typeof err.data === "object") {
    const out: Errors = {};
    for (const [k, v] of Object.entries(err.data as Record<string, unknown>)) {
      const msg = [v].flat().filter((m): m is string => typeof m === "string").join(" ");
      if (!msg) continue;
      if (k === "description" || k === "amount" || k === "fee_item" || k === "kind") out[k] = msg;
      else out.form = [out.form, msg].filter(Boolean).join(" ");
    }
    if (Object.keys(out).length) return out;
  }
  return { form: actionError(err, fallback) };
}

/**
 * Adds one adjustment line to an invoice: a charge (adds to the total) or a discount
 * (takes away). The amount is checked before sending; server messages land on the
 * field they are about. Calls `onAdded` with the refreshed invoice.
 */
export function InvoiceLineForm({ invoice, items, onAdded }: { invoice: Invoice; items: FeeItem[]; onAdded: (inv: Invoice) => void }) {
  const [kind, setKind] = useState<InvoiceLineKind>("charge");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [feeItem, setFeeItem] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");
  const inFlight = useRef(false);
  const descRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const next: Errors = {};
    const desc = description.trim();
    if (!desc) next.description = copy.descriptionRequired;
    const parsed = parseMoney(amount);
    if (!parsed.ok) next.amount = moneyProblems[parsed.problem];
    else if (parsed.empty) next.amount = copy.amountRequired;
    setErrors(next);
    setDone("");
    if (next.description) return descRef.current?.focus();
    if (next.amount || !parsed.ok || parsed.empty) return amountRef.current?.focus();

    inFlight.current = true;
    setSaving(true);
    try {
      const updated = await financeApi.addInvoiceLine(invoice.id, {
        kind,
        description: desc,
        amount: parsed.api,
        fee_item: feeItem ? Number(feeItem) : null,
      });
      setDescription("");
      setAmount("");
      setFeeItem("");
      setKind("charge");
      setDone(copy.lineAdded);
      onAdded(updated);
    } catch (err) {
      const found = serverErrors(err, copy.lineFailed);
      setErrors(found);
      if (found.description) descRef.current?.focus();
      else if (found.amount) amountRef.current?.focus();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const err = (field: keyof Errors, id: string) =>
    errors[field] ? (
      <p id={id} className="mt-1 text-sm font-semibold text-accent-800">
        {errors[field]}
      </p>
    ) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <fieldset>
        <legend className={labelClass}>{copy.kindLegend}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(["charge", "discount"] as const).map((k) => (
            <label
              key={k}
              className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border px-3 py-2.5 ${kind === k ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface"}`}
            >
              <input type="radio" name="line-kind" checked={kind === k} onChange={() => setKind(k)} className="mt-1 h-5 w-5 shrink-0 accent-primary-700" />
              <span>
                <span className="block font-bold text-primary-900">{copy.kind[k]}</span>
                <span className="block text-sm text-ink-muted">{copy.kindHelp[k]}</span>
              </span>
            </label>
          ))}
        </div>
        {err("kind", "line-kind-error")}
      </fieldset>
      <div>
        <label htmlFor="line-description" className={labelClass}>{copy.lineDescription}</label>
        <input
          ref={descRef}
          id="line-description"
          value={description}
          maxLength={200}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={copy.descriptionPlaceholder}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? "line-description-error" : undefined}
          className={`${fieldClass} min-h-11`}
        />
        {err("description", "line-description-error")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="line-amount" className={labelClass}>{copy.lineAmount}</label>
          <input
            ref={amountRef}
            id="line-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? "line-amount-error" : undefined}
            className={`${fieldClass} min-h-11 text-right tabular-nums`}
          />
          {err("amount", "line-amount-error")}
        </div>
        <div>
          <label htmlFor="line-item" className={labelClass}>{copy.lineItem}</label>
          <select
            id="line-item"
            value={feeItem}
            onChange={(e) => setFeeItem(e.target.value)}
            aria-invalid={errors.fee_item ? true : undefined}
            aria-describedby={errors.fee_item ? "line-item-error" : undefined}
            className={`${fieldClass} min-h-11`}
          >
            <option value="">{copy.noItem}</option>
            {sortItems(items).map((i) => (
              <option key={i.id} value={i.id}>{i.is_active ? i.name : copy.inactiveItem(i.name)}</option>
            ))}
          </select>
          {err("fee_item", "line-item-error")}
        </div>
      </div>
      {errors.form && (
        <p role="alert" className="font-semibold text-accent-800">
          {errors.form}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-full bg-primary-800 px-6 py-2.5 font-bold text-ink-inverse hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60"
        >
          {saving ? copy.addingLine : copy.addLine}
        </button>
        <p role="status" aria-live="polite" className="font-semibold text-primary-800">
          {done}
        </p>
      </div>
    </form>
  );
}
