"use client";

import Link from "next/link";
import { setupSteps as copy } from "@/content/finance";
import type { ApiState } from "@/lib/useApi";
import { feesDone, generateDone, nextStep, pricedOfNeeded, type SetupProgress, type SetupStep } from "@/lib/useSetupProgress";
import { PortalIcon } from "./PortalIcon";

const ORDER: SetupStep[] = ["items", "fees", "optIns", "generate"];

function status(step: SetupStep, p: SetupProgress): { text: string; done: boolean } {
  const s = copy.steps;
  switch (step) {
    case "items":
      return { text: s.items.status(p.activeItems), done: p.activeItems > 0 };
    case "fees":
      return { text: s.fees.status(pricedOfNeeded(p), p.gradesNeeded.length), done: feesDone(p) };
    case "optIns":
      return { text: s.optIns.status(p.ticks), done: false };
    case "generate":
      return { text: s.generate.status(p.invoices, p.studentsToInvoice), done: generateDone(p) };
  }
}

/**
 * The term's setup at a glance: items -> fees -> optional items -> generate.
 * Shows where the bursar is (aria-current="step"), what is done, and which step
 * comes next, so a first-time bursar never has to guess the order.
 */
export function FeeSetupSteps({ state, current }: { state: ApiState<SetupProgress>; current?: SetupStep }) {
  const progress = state.status === "ready" ? state.data : null;
  const next = progress ? nextStep(progress) : null;

  return (
    <nav aria-labelledby="setup-steps-title" className="mb-8 rounded-2xl border border-surface-border bg-surface-muted p-5 sm:p-6 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {/* Same padding and title as the dashboard panels (DashboardCard) it sits among on the bursar home. */}
        <h2 id="setup-steps-title" className="text-xl font-bold">
          {copy.title}
        </h2>
        <p className="text-sm text-ink-muted">
          {state.status === "loading"
            ? copy.loading
            : progress?.term
              ? copy.forTerm(progress.term.label)
              : progress
                ? copy.noTerm
                : null}
        </p>
      </div>
      {/* One column on phones: two 170px columns wrapped each step's status over four lines. */}
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {ORDER.map((step, i) => {
          const s = copy.steps[step];
          const st = progress ? status(step, progress) : null;
          const here = step === current;
          const isNext = step === next;
          return (
            <li key={step}>
              <Link
                href={s.href}
                aria-current={here ? "step" : undefined}
                className={`flex h-full min-h-11 items-start gap-3 rounded-xl border px-3 py-3 transition-colors motion-reduce:transition-none ${
                  here
                    ? "border-primary-800 bg-primary-800 text-ink-inverse"
                    : isNext
                      ? "border-accent-400 bg-surface hover:bg-accent-50"
                      : "border-surface-border bg-surface hover:bg-primary-50"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    st?.done
                      ? "bg-primary-100 text-primary-800"
                      : here
                        ? "bg-accent-300 text-primary-950"
                        : "bg-surface-muted text-primary-800 ring-1 ring-surface-border"
                  }`}
                >
                  {st?.done ? <PortalIcon name="check" className="h-4 w-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block font-bold ${here ? "text-ink-inverse" : "text-primary-900"}`}>
                    <span className="sr-only">{copy.stepPrefix(i + 1)}</span>
                    {s.label}
                  </span>
                  <span className={`block text-sm ${here ? "text-primary-100" : "text-ink-muted"}`}>{st ? st.text : s.what}</span>
                  {(here || isNext || st?.done) && (
                    <span
                      className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
                        here ? "bg-accent-300 text-primary-950" : isNext ? "bg-accent-100 text-accent-900" : "bg-primary-50 text-primary-800"
                      }`}
                    >
                      {here ? copy.youAreHere : isNext ? copy.next : copy.done}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
