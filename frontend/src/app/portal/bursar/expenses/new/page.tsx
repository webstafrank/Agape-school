import type { Metadata } from "next";
import { PortalPage } from "@/components/PortalPage";
import { RecordExpense } from "@/components/RecordExpense";
import { financePages } from "@/content/finance";

const copy = financePages.newExpense;

export const metadata: Metadata = { title: copy.title };

export default function BursarNewExpensePage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <RecordExpense />
    </PortalPage>
  );
}
