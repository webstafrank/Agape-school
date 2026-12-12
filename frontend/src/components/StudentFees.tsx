"use client";

import Link from "next/link";
import { myReceipts } from "@/content/finance";
import { studentPortal } from "@/content/portal";
import { getFees, type FeeRecord } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";

const copy = studentPortal.fees;
const loadFees = () => getFees();

export function FeeSummary({ fee }: { fee: FeeRecord }) {
  const paidUp = Number(fee.balance) <= 0;
  // Sized by its own width (container queries), since it sits in a third-width home card, a
  // half-width one and a full-width fees page. Under 20rem: label above amount. From 20rem: one
  // row per figure (label left, amount right). From 32rem: three tiles, amount at the bottom, so a
  // wrapped label never pushes its amount out of line. Amounts never break mid-number.
  const tile =
    "flex flex-col gap-0.5 rounded-xl px-4 py-3 @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-3 @lg:flex-col @lg:items-stretch @lg:justify-start @lg:gap-0 @lg:px-2 @lg:text-center";
  const label = "text-xs font-bold uppercase tracking-wide text-ink-muted";
  const amount = "whitespace-nowrap font-bold tabular-nums @lg:mt-auto @lg:pt-1";
  return (
    <div className="@container">
      <dl className="grid gap-2 @lg:grid-cols-3 @lg:gap-3">
        <div className={`${tile} bg-surface`}>
          <dt className={label}>{copy.due}</dt>
          <dd className={`${amount} text-primary-900`}>{formatMoney(fee.amount_due)}</dd>
        </div>
        <div className={`${tile} bg-surface`}>
          <dt className={label}>{copy.paid}</dt>
          <dd className={`${amount} text-primary-900`}>{formatMoney(fee.amount_paid)}</dd>
        </div>
        <div className={`${tile} ${paidUp ? "bg-primary-50" : "bg-accent-100"}`}>
          <dt className={label}>{copy.balance}</dt>
          <dd className={`${amount} ${paidUp ? "text-primary-900" : "text-accent-900"}`}>{formatMoney(fee.balance)}</dd>
        </div>
      </dl>
    </div>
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
