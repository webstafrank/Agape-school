import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentReceipt } from "@/components/PaymentReceipt";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.payment;

export const metadata: Metadata = { title: copy.title };

// Next 16: params is a Promise. Only whole-number ids can be receipts; anything else is a 404.
export default async function BursarPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
  return (
    <PortalPage title={copy.title} printHeader={false}>
      <PaymentReceipt id={Number(id)} />
    </PortalPage>
  );
}
