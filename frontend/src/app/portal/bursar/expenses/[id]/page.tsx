import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExpenseVoucher } from "@/components/ExpenseVoucher";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.expense;

export const metadata: Metadata = { title: copy.title };

// Next 16: params is a Promise. Only whole-number ids can be vouchers; anything else is a 404.
export default async function BursarExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  return (
    <PortalPage title={copy.title} printHeader={false}>
      <ExpenseVoucher id={Number(id)} />
    </PortalPage>
  );
}
