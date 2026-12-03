"use client";

import { useRef, useState, type FormEvent } from "react";
import { invoiceDetail as copy } from "@/content/finance";
import { ApiError, financeApi, type Invoice } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { fieldClass, labelClass } from "@/lib/styles";

/**
 * Voids an invoice in two deliberate steps: open the panel (which explains what
 * voiding does), give a reason (required), then confirm with a button that names
 * the invoice. Calls `onVoided` with the refreshed invoice.
 */
export function VoidInvoicePanel({ invoice, onVoided }: { invoice: Invoice; onVoided: (inv: Invoice) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const why = reason.trim();
    if (!why) {
      setError(copy.reasonRequired);
      reasonRef.current?.focus();
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      onVoided(await financeApi.voidInvoice(invoice.id, why));
    } catch (err) {
      const reasonMsg =
        err instanceof ApiError && err.status === 400 && err.data && typeof err.data === "object"
          ? [(err.data as Record<string, unknown>).reason].flat().filter((m): m is string => typeof m === "string").join(" ")
          : "";
      setError(reasonMsg || actionError(err, copy.voidFailed));
      reasonRef.current?.focus();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 rounded-full border border-accent-300 px-5 font-bold text-accent-800 hover:bg-accent-50"
      >
        {copy.voidStart}
      </button>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl border-2 border-accent-300 bg-accent-50 p-4 sm:p-5">
      <p className="text-accent-900">{copy.voidLead}</p>
      <div>
        <label htmlFor="void-reason" className={labelClass}>{copy.voidReason}</label>
        <p id="void-reason-hint" className="text-sm text-ink-muted">{copy.voidReasonHint}</p>
        <textarea
          ref={reasonRef}
          id="void-reason"
          autoFocus
          rows={3}
          maxLength={300}
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "void-reason-hint void-reason-error" : "void-reason-hint"}
          className={fieldClass}
        />
        {error && (
          <p id="void-reason-error" role="alert" className="mt-1 text-sm font-semibold text-accent-800">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-full bg-accent-800 px-6 font-bold text-ink-inverse hover:bg-accent-700 disabled:cursor-wait disabled:opacity-60"
        >
          {saving ? copy.voiding : copy.voidConfirm(invoice.number)}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setOpen(false);
            setReason("");
            setError("");
          }}
          className="min-h-11 rounded-full border border-primary-300 bg-surface px-5 font-bold text-primary-800 hover:bg-primary-50"
        >
          {copy.voidCancel}
        </button>
      </div>
    </form>
  );
}
