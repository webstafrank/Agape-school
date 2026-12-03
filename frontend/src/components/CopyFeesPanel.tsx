"use client";

import { useRef, useState } from "react";
import { copyFees as copy, gradeLabels } from "@/content/finance";
import { financeApi, type CopyFeesReport, type Grade, type Term } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { GRADES } from "@/lib/finance";
import { PortalIcon } from "./PortalIcon";

const button =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-300 bg-surface px-5 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-60";

/** Every line of a copy report, in school order, in plain words. */
function copyReportLines(report: CopyFeesReport): string[] {
  const lines: string[] = [];
  for (const g of GRADES as Grade[]) {
    const label = gradeLabels[g];
    if (report.copied[g]) lines.push(copy.copied(label, report.copied[g]!));
    if (report.skipped[g] === "locked") lines.push(copy.skippedLocked(label));
    if (report.skipped[g] === "already_has_fees") lines.push(copy.skippedHasFees(label));
    const inactive = report.skipped_inactive_items[g];
    if (inactive?.length) lines.push(copy.inactive(label, inactive));
  }
  return lines;
}

/**
 * "Copy fees from <previous term>": explains exactly what copying does before it
 * happens, then reports grade by grade what was copied and what was left alone.
 * Disabled, with the reason shown, when there is no earlier term or unsaved edits.
 */
export function CopyFeesPanel({
  from,
  to,
  blockedReason,
  onCopied,
}: {
  from: Term | undefined;
  to: Term;
  /** Shown instead of copying, e.g. while the fee table has unsaved changes. */
  blockedReason?: string;
  onCopied: () => void;
}) {
  const [stage, setStage] = useState<"idle" | "confirm" | "copying">("idle");
  const [report, setReport] = useState<CopyFeesReport | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const reason = !from ? copy.noEarlier : blockedReason;

  async function doCopy() {
    if (!from || inFlight.current) return;
    inFlight.current = true;
    setStage("copying");
    setError("");
    try {
      const result = await financeApi.copyFees(from.id, to.id);
      setReport(result);
      setStage("idle");
      onCopied();
    } catch (err) {
      setError(actionError(err, copy.failed));
      setStage("confirm");
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <section aria-label={from ? copy.button(from.label) : copy.noEarlier} className="mb-6">
      {stage === "idle" && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={!!reason}
            aria-describedby={reason ? "copy-blocked" : undefined}
            onClick={() => {
              setReport(null);
              setStage("confirm");
            }}
            className={button}
          >
            <PortalIcon name="layers" className="h-5 w-5" />
            {from ? copy.button(from.label) : copy.buttonNoEarlier}
          </button>
          {reason && (
            <p id="copy-blocked" className="text-sm text-ink-muted">
              {reason}
            </p>
          )}
        </div>
      )}

      {stage !== "idle" && from && (
        <div className="rounded-2xl border border-primary-200 bg-primary-50 p-4 sm:p-5">
          <h3 className="text-lg font-bold text-primary-900">{copy.explainTitle(from.label, to.label)}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink">
            {copy.explain.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="mt-3 font-semibold text-accent-800">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void doCopy()}
              disabled={stage === "copying"}
              className="min-h-11 rounded-full bg-primary-800 px-6 font-bold text-ink-inverse hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60"
            >
              {stage === "copying" ? copy.copying : copy.confirm}
            </button>
            <button type="button" onClick={() => setStage("idle")} disabled={stage === "copying"} className={button}>
              {copy.cancel}
            </button>
          </div>
        </div>
      )}

      {report && stage === "idle" && (
        <div role="status" className="mt-4 rounded-2xl border border-surface-border bg-surface p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-bold text-primary-900">{copy.reportTitle}</h3>
            <button type="button" onClick={() => setReport(null)} className={button}>
              {copy.dismiss}
            </button>
          </div>
          <p className="mt-1 font-semibold text-primary-800">{copy.copiedTotal(report.rows_copied)}</p>
          <ul className="mt-2 space-y-1 text-sm text-ink">
            {copyReportLines(report).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
