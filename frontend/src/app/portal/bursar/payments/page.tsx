import type { Metadata } from "next";
import { Suspense } from "react";
import { PaymentList } from "@/components/PaymentList";
import { PortalPage } from "@/components/PortalPage";
import { financePages } from "@/content/finance";

const copy = financePages.payments;

export const metadata: Metadata = { title: copy.title };

export default function BursarPaymentsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      {/* PaymentList reads its filters via useSearchParams. */}
      <Suspense>
        <PaymentList />
      </Suspense>
    </PortalPage>
  );
}
