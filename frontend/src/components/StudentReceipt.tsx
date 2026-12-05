"use client";

import Link from "next/link";
import { useCallback } from "react";
import { receipt as copy } from "@/content/finance";
import { ApiError, financeApi } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";
import { ReceiptView } from "./ReceiptView";

const loadStatement = () => financeApi.myStatement();

/**
 * One of the signed-in student's own receipts, printable. Another student's id (or a void
 * receipt) is a 404 from the server, shown as "not found": the page can't tell which.
 * No void details or office notes exist in what the server sends a student.
 */
export function StudentReceipt({ id }: { id: number }) {
  const load = useCallback(() => financeApi.myReceipt(id), [id]);
  const state = useApi(load);
  const balance = useApi(loadStatement);

  if (state.status === "error" && state.error instanceof ApiError && state.error.status === 404) {
    return (
      <EmptyState role="alert">
        {copy.notFound}{" "}
        <Link href="/portal/student/receipts" className="font-bold text-primary-800 underline">
          {copy.backStudent}
        </Link>
      </EmptyState>
    );
  }
  return (
    <AsyncView state={state} reload={state.reload}>
      {(receipt) => (
        <ReceiptView
          receipt={receipt}
          balance={balance}
          actions={
            <>
              <Link href="/portal/student/receipts" className="inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2">
                <PortalIcon name="arrow" className="h-5 w-5 rotate-180" />
                {copy.backStudent}
              </Link>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-5 font-bold text-ink-inverse hover:bg-primary-700"
              >
                <PortalIcon name="printer" className="h-5 w-5" />
                {copy.print}
              </button>
            </>
          }
        />
      )}
    </AsyncView>
  );
}
