"use client";

import Link from "next/link";
import { myReceipts } from "@/content/finance";
import { studentPortal } from "@/content/portal";
import { getFees, type FeeRecord } from "@/lib/api";
import { formatKes } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";

const copy = studentPortal.fees;
const loadFees = () => getFees();

export function FeeSummary({ fee }: { fee: FeeRecord }) {
  const paidUp = Number(fee.balance) <= 0;
  // Each tile is a column with the amount at the bottom: a label that wraps on a phone
  // ("AMOUNT DUE") never pushes its amount out of line with the others.
  return (
    <dl className="grid grid-cols-3 gap-3 text-center">
      <div className="flex flex-col rounded-xl bg-surface px-2 py-3">
        <dt className="text-xs font-bold uppercase tracking-wide text-ink-muted">{copy.due}</dt>
        <dd className="mt-auto pt-1 font-bold tabular-nums text-primary-900">{formatKes(fee.amount_due)}</dd>
      </div>
      <div className="flex flex-col rounded-xl bg-surface px-2 py-3">
        <dt className="text-xs font-bold uppercase tracking-wide text-ink-muted">{copy.paid}</dt>
        <dd className="mt-auto pt-1 font-bold tabular-nums text-primary-900">{formatKes(fee.amount_paid)}</dd>
      </div>
      <div className={`flex flex-col rounded-xl px-2 py-3 ${paidUp ? "bg-primary-50" : "bg-accent-100"}`}>
        <dt className="text-xs font-bold uppercase tracking-wide text-ink-muted">{copy.balance}</dt>
        <dd className={`mt-auto pt-1 font-bold tabular-nums ${paidUp ? "text-primary-900" : "text-accent-900"}`}>
          {formatKes(fee.balance)}
        </dd>
      </div>
    </dl>
  );
}

export function StudentFees() {
  const state = useApi(loadFees);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(fees) =>
        fees.length === 0 ? (
          <EmptyState>{copy.empty}</EmptyState>
        ) : (
          <>
            <ul className="grid gap-6 md:grid-cols-2">
              {fees.map((fee) => (
                <li key={fee.id} className="rounded-2xl bg-surface-muted p-5">
                  <h2 className="mb-4 text-xl font-bold">{fee.term_label}</h2>
                  <FeeSummary fee={fee} />
                  {Number(fee.balance) <= 0 && <p className="mt-3 font-semibold text-primary-800">{copy.fullyPaid}</p>}
                </li>
              ))}
            </ul>
            <p className="mt-8 text-ink-muted">{copy.note}</p>
            <Link href="/portal/student/receipts" className="mt-4 inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2">
              {myReceipts.feesLink}
              <PortalIcon name="arrow" className="h-5 w-5" />
            </Link>
          </>
        )
      }
    </AsyncView>
  );
}
