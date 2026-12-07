"use client";

import Link from "next/link";
import { useCallback, useState, useSyncExternalStore } from "react";
import { voucher as copy } from "@/content/finance";
import { ApiError, financeApi, type Expense } from "@/lib/api";
import { EXPENSES_PATH, lastListHref } from "@/lib/expenses";
import { schoolToday } from "@/lib/payments";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";
import { VoidPanel } from "./VoidPanel";
import { VoucherView } from "./VoucherView";

const linkClass = "inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2";
const buttonClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-300 bg-surface px-5 font-bold text-primary-800 hover:bg-primary-50";
const printClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-5 font-bold text-ink-inverse hover:bg-primary-700";

/**
 * The bursar's payment voucher: print, record another, void (with a reason). There is no edit
 * and no delete: an expense is immutable once posted, only voided.
 */
export function ExpenseVoucher({ id }: { id: number }) {
  const load = useCallback(() => financeApi.expense(id), [id]);
  const state = useApi(load);

  if (state.status === "error" && state.error instanceof ApiError && state.error.status === 404) {
    return (
      <EmptyState role="alert">
        {copy.notFound}{" "}
        <Link href="/portal/bursar/expenses" className="font-bold text-primary-800 underline">
          {copy.back}
        </Link>
      </EmptyState>
    );
  }
  return (
    <AsyncView state={state} reload={state.reload}>
      {(expense) => <VoucherWithActions key={expense.id} initial={expense} />}
    </AsyncView>
  );
}

const noSubscribe = () => () => {};
/** The list with the filters the bursar last used in this tab (read after hydration; the plain list before). */
const useBackHref = () => useSyncExternalStore(noSubscribe, () => lastListHref(schoolToday()), () => EXPENSES_PATH);

function VoucherWithActions({ initial }: { initial: Expense }) {
  const backHref = useBackHref();
  const [expense, setExpense] = useState(initial);
  const [notice, setNotice] = useState("");

  return (
    <div className="space-y-8">
      <VoucherView
        expense={expense}
        actions={
          <>
            <Link href={backHref} className={linkClass}>
              <PortalIcon name="arrow" className="h-5 w-5 rotate-180" />
              {copy.back}
            </Link>
            <div className="flex flex-wrap gap-2">
              <Link href="/portal/bursar/expenses/new" className={buttonClass}>
                <PortalIcon name="cart" className="h-5 w-5" />
                {copy.another}
              </Link>
              <button type="button" onClick={() => window.print()} className={printClass}>
                <PortalIcon name="printer" className="h-5 w-5" />
                {copy.print}
              </button>
            </div>
          </>
        }
      />

      <p role="status" aria-live="polite" className="font-semibold text-primary-800 print:hidden">
        {notice}
      </p>

      {!expense.voided && (
        <section aria-labelledby="void-title" className="print:hidden">
          <h2 id="void-title" className="text-xl font-bold text-primary-900">{copy.voidTitle}</h2>
          <div className="mt-3">
            <VoidPanel
              number={expense.voucher_number}
              copy={copy}
              onVoid={(reason) => financeApi.voidExpense(expense.id, reason)}
              onVoided={(updated) => {
                setExpense(updated);
                setNotice(copy.voided);
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
