"use client";

import Link from "next/link";
import { methodLabels, myReceipts as copy } from "@/content/finance";
import { financeApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";

const loadReceipts = () => financeApi.myReceipts();
const day = (ymd: string) => formatDate(`${ymd}T12:00:00Z`);

/** The signed-in student's own receipts, newest first. The server never sends void ones. */
export function StudentReceipts() {
  const state = useApi(loadReceipts);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(receipts) =>
        receipts.length === 0 ? (
          <EmptyState>{copy.empty}</EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {[...receipts]
              .sort((a, b) => b.paid_on.localeCompare(a.paid_on) || b.id - a.id)
              .map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/portal/student/receipts/${r.id}`}
                    aria-label={copy.view(r.receipt_number, day(r.paid_on), formatMoney(r.amount))}
                    className="block rounded-2xl border border-surface-border bg-surface p-4 hover:bg-primary-50"
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-bold text-primary-800">{r.receipt_number}</span>
                      <span className="text-sm text-ink-muted">{day(r.paid_on)}</span>
                    </span>
                    <span className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="text-sm text-ink-muted">{methodLabels[r.method] ?? r.method_label}</span>
                      <span className="text-lg font-bold text-primary-900 tabular-nums">{formatMoney(r.amount)}</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        )
      }
    </AsyncView>
  );
}
