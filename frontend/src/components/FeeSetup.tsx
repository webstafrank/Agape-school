"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { copyFees, feeGrid, setupSteps } from "@/content/finance";
import { portalShell } from "@/content/portal";
import { financeApi, type FeeItem, type Term } from "@/lib/api";
import { defaultTerm, previousTerm } from "@/lib/finance";
import { useApi } from "@/lib/useApi";
import { useSetupProgress } from "@/lib/useSetupProgress";
import { AsyncView } from "./AsyncView";
import { CopyFeesPanel } from "./CopyFeesPanel";
import { EmptyState } from "./EmptyState";
import { FeeGrid } from "./FeeGrid";
import { FeeSetupSteps } from "./FeeSetupSteps";
import { TermPicker } from "./TermPicker";

const loadSetup = () => Promise.all([financeApi.terms(), financeApi.feeItems()]);

/** Term fees page: setup steps, term picker, "copy from last term", and the fee table. */
export function FeeSetup() {
  const setup = useApi(loadSetup);
  return (
    <AsyncView state={setup} reload={setup.reload}>
      {([terms, items]) => <TermFees terms={terms} items={items} />}
    </AsyncView>
  );
}

function TermFees({ terms, items }: { terms: Term[]; items: FeeItem[] }) {
  const [termId, setTermId] = useState(() => defaultTerm(terms)?.id ?? null);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const progress = useSetupProgress(termId, version);
  const term = terms.find((t) => t.id === termId);

  // Tagged with what it was loaded for: useApi keeps old data on screen while refetching,
  // and the table must never start from another term's (or pre-copy) rows.
  const wanted = `${termId}-${version}`;
  const load = useCallback(
    async () => ({ tag: `${termId}-${version}`, rows: termId === null ? [] : await financeApi.feeStructures({ term: termId }) }),
    [termId, version],
  );
  const structures = useApi(load);
  const reloadProgress = progress.reload;
  const onSaved = useCallback(() => reloadProgress(), [reloadProgress]);

  if (!term) {
    return (
      <>
        <FeeSetupSteps state={progress} current="fees" />
        <EmptyState>{setupSteps.noTerm}</EmptyState>
      </>
    );
  }
  const usable = items.filter((i) => i.is_active);

  return (
    <>
      <FeeSetupSteps state={progress} current="fees" />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <TermPicker
          id="fees-term"
          terms={terms}
          value={term.id}
          onChange={(id) => {
            if (dirty && !window.confirm(portalShell.leaveUnsaved)) return;
            setDirty(false);
            setTermId(id);
          }}
        />
      </div>
      {usable.length === 0 ? (
        <EmptyState>
          {feeGrid.noItems}{" "}
          <Link href="/portal/bursar/fee-items" className="font-bold text-primary-800 underline">
            {feeGrid.addItemsLink}
          </Link>
        </EmptyState>
      ) : (
        <>
          <CopyFeesPanel
            key={term.id}
            from={previousTerm(terms, term)}
            to={term}
            blockedReason={dirty ? copyFees.saveFirst : undefined}
            onCopied={() => setVersion((v) => v + 1)}
          />
          <AsyncView state={structures} reload={structures.reload}>
            {({ tag, rows }) =>
              tag === wanted ? (
                // Remount on a new term or after a copy, so the table starts from fresh data.
                <FeeGrid key={tag} term={term} items={items} structures={rows} onSaved={onSaved} onDirtyChange={setDirty} />
              ) : (
                <p role="status" className="py-6 text-ink-muted">{setupSteps.loading}</p>
              )
            }
          </AsyncView>
        </>
      )}
    </>
  );
}
