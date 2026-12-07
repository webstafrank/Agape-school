import type { Metadata } from "next";
import { ExpenseCategoriesSetup } from "@/components/ExpenseCategoriesSetup";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.expenseCategories;

export const metadata: Metadata = { title: copy.title };

export default function BursarExpenseCategoriesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <ExpenseCategoriesSetup />
    </PortalPage>
  );
}
