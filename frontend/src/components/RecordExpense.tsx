"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { expenseForm as copy } from "@/content/finance";
import { financeApi } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { ExpenseForm } from "./ExpenseForm";

// Active categories only: an inactive one can't take new expenses.
const loadCategories = () => financeApi.expenseCategories();

/**
 * Recording an expense: load the active categories, then the form. With no active category
 * there is nothing to file it under, so the page says how to add one. On success the payment
 * voucher opens (owner decision: no auto-print).
 */
export function RecordExpense() {
  const router = useRouter();
  const categories = useApi(loadCategories);
  return (
    <AsyncView state={categories} reload={categories.reload}>
      {(list) =>
        list.length === 0 ? (
          <EmptyState role="status">
            {copy.noCategories}{" "}
            <Link href="/portal/bursar/expenses/categories" className="font-bold text-primary-800 underline">
              {copy.addCategory}
            </Link>
          </EmptyState>
        ) : (
          <div className="max-w-3xl rounded-2xl bg-surface-muted p-4 sm:p-6">
            <ExpenseForm categories={list} onRecorded={(e) => router.push(`/portal/bursar/expenses/${e.id}`)} />
          </div>
        )
      }
    </AsyncView>
  );
}
