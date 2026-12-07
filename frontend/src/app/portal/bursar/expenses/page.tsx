import type { Metadata } from "next";
import { Suspense } from "react";
import { ExpenseList } from "@/components/ExpenseList";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.expenses;

export const metadata: Metadata = { title: copy.title };

export default function BursarExpensesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      {/* ExpenseList reads its filters via useSearchParams. */}
      <Suspense>
        <ExpenseList />
      </Suspense>
    </PortalPage>
  );
}
