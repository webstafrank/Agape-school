import type { Metadata } from "next";
import { Suspense } from "react";
import { CashbookReport } from "@/components/CashbookReport";
import { PortalPage } from "@/components/PortalPage";
import { ReportTabs } from "@/components/ReportTabs";
import { financeReports } from "@/content/finance";

const copy = financeReports.cashbook;
const BASE = "/portal/bursar/reports";

export const metadata: Metadata = { title: copy.title };

export default function BursarCashbookPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <ReportTabs base={BASE} />
      {/* The report reads its period from the URL via useSearchParams. */}
      <Suspense>
        <CashbookReport base={BASE} linkReceipts />
      </Suspense>
    </PortalPage>
  );
}
