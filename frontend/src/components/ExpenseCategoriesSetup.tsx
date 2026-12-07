"use client";

import Link from "next/link";
import { expenseCategories as copy } from "@/content/finance";
import { financeApi } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { ExpenseCategoriesManager } from "./ExpenseCategoriesManager";
import { PortalIcon } from "./PortalIcon";

// Inactive ones too: the bursar reactivates them here.
const loadCategories = () => financeApi.expenseCategories(true);

const linkClass = "inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2";

/** Expense categories page: links back to the expense screens, then the manager. */
export function ExpenseCategoriesSetup() {
  const state = useApi(loadCategories);
  return (
    <>
      <div className="mb-6 flex flex-wrap gap-x-6 gap-y-1">
        <Link href="/portal/bursar/expenses" className={linkClass}>
          <PortalIcon name="arrow" className="h-5 w-5 rotate-180" />
          {copy.backToExpenses}
        </Link>
        <Link href="/portal/bursar/expenses/new" className={linkClass}>
          <PortalIcon name="cart" className="h-5 w-5" />
          {copy.recordExpense}
        </Link>
      </div>
      <AsyncView state={state} reload={state.reload}>
        {(list) => <ExpenseCategoriesManager initial={list} />}
      </AsyncView>
    </>
  );
}
