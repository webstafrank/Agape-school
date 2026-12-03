"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { generate as copy, gradeLabels, setupSteps } from "@/content/finance";
import { financeApi, type GenerateInvoicesReport, type Term } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { defaultTerm, GRADES } from "@/lib/finance";
import { useApi } from "@/lib/useApi";
import { useSetupProgress } from "@/lib/useSetupProgress";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { FeeSetupSteps } from "./FeeSetupSteps";
import { GenerateReport } from "./GenerateReport";
import { PortalIcon } from "./PortalIcon";
import { TermPicker } from "./TermPicker";

const loadTerms = () => financeApi.terms();

const primary =
  "inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-6 py-2.5 font-bold text-ink-inverse hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60";
const secondary =
  "inline-flex min-h-11 items-center rounded-full border border-primary-300 bg-surface px-5 font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-60";

/** Generate invoices page: pick a term, see what's ready, confirm, then read the report. */
export function GenerateInvoices() {
  const terms = useApi(loadTerms);
  return (
    <AsyncView state={terms} reload={terms.reload}>
      {(list) => <Generator terms={list} />}
    </AsyncView>
  );
}

function Generator({ terms }: { terms: Term[] }) {
  const [termId, setTermId] = useState(() => defaultTerm(terms)?.id ?? null);
  const [stage, setStage] = useState<"idle" | "confirm" | "generating">("idle");
  const [report, setReport] = useState<GenerateInvoicesReport | null>(null);
  const [error, setError] = useState("");
  const [runs, setRuns] = useState(0);
  const inFlight = useRef(false);
  const progress = useSetupProgress(termId, runs);
  const term = terms.find((t) => t.id === termId);

  // Tagged with its term: useApi keeps the last data on screen while the next term loads.
  // `runs` is a dependency so the readiness check refreshes after each generate.
  const loadTable = useCallback(
    async () => ({ termId, runs, rows: termId === null ? [] : await financeApi.feeStructures({ term: termId }) }),
    [termId, runs],
  );
  const table = useApi(loadTable);
  const reportRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Move to the report so keyboard and screen reader users land on the result.
    if (report) reportRef.current?.focus();
  }, [report]);

  if (!term) {
    return (
      <>
        <FeeSetupSteps state={progress} current="generate" />
        <EmptyState>{setupSteps.noTerm}</EmptyState>
      </>
    );
  }

  async function run() {
    if (!term || inFlight.current) return;
    inFlight.current = true;
    setStage("generating");
    setError("");
    try {
      const result = await financeApi.generateInvoices(term.id);
      setReport(result);
      setStage("idle");
      setRuns((n) => n + 1);
    } catch (err) {
      setError(actionError(err, copy.failed));
      setStage("confirm");
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <>
      <FeeSetupSteps state={progress} current="generate" />
      <div className="mb-6">
        <TermPicker
          id="generate-term"
          terms={terms}
          value={term.id}
          onChange={(id) => {
            if (inFlight.current) return;
            setTermId(id);
            setReport(null);
            setStage("idle");
            setError("");
          }}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="readiness-title" className="rounded-2xl border border-surface-border bg-surface p-5">
          <h2 id="readiness-title" className="text-xl font-bold text-primary-900">{copy.readinessTitle(term.label)}</h2>
          <div className="mt-2">
            <AsyncView state={table} reload={table.reload}>
              {({ termId: loadedFor, rows }) => {
                if (loadedFor !== term.id) return <p className="text-ink-muted">{copy.readinessLoading}</p>;
                const priced = new Set(rows.filter((r) => !r.is_optional).map((r) => r.grade));
                const missing = GRADES.filter((g) => !priced.has(g));
                return (
                  <>
                    <p className="font-semibold text-primary-900">{copy.gradesPriced(priced.size)}</p>
                    <p className={`mt-1 text-sm ${missing.length ? "text-accent-900" : "text-ink-muted"}`}>
                      {missing.length ? copy.gradesMissing(missing.map((g) => gradeLabels[g]).join(", ")) : copy.allPriced}
                    </p>
                  </>
                );
              }}
            </AsyncView>
          </div>
        </section>
        <section aria-labelledby="what-happens-title" className="rounded-2xl border border-surface-border bg-surface-muted p-5">
          <h2 id="what-happens-title" className="text-xl font-bold text-primary-900">{copy.whatHappensTitle}</h2>
          <ul className="mt-2 space-y-2">
            {copy.whatHappens(term.label).map((line) => (
              <li key={line} className="flex gap-2 text-ink">
                <PortalIcon name="check" className="mt-0.5 h-5 w-5 text-primary-600" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-6">
        {stage === "idle" && (
          <button
            type="button"
            onClick={() => {
              setStage("confirm");
              setError("");
            }}
            className={primary}
          >
            <PortalIcon name="sparkles" className="h-5 w-5" />
            {report ? copy.runAgain : copy.start(term.label)}
          </button>
        )}
        {stage !== "idle" && (
          <div role="group" aria-labelledby="confirm-title" className="rounded-2xl border-2 border-primary-300 bg-primary-50 p-5">
            <h2 id="confirm-title" className="text-xl font-bold text-primary-900">{copy.confirmTitle(term.label)}</h2>
            <p className="mt-1 text-ink">{copy.confirmBody}</p>
            {error && (
              <p role="alert" className="mt-3 font-semibold text-accent-800">
                {error}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void run()} disabled={stage === "generating"} aria-busy={stage === "generating" || undefined} className={primary}>
                {stage === "generating" ? copy.generating : copy.confirm}
              </button>
              <button type="button" onClick={() => setStage("idle")} disabled={stage === "generating"} className={secondary}>
                {copy.cancel}
              </button>
            </div>
          </div>
        )}
      </div>

      {report && (
        <div ref={reportRef} tabIndex={-1} className="mt-8 border-t border-surface-border pt-8 focus:outline-none">
          <GenerateReport report={report} term={term} />
        </div>
      )}
    </>
  );
}
