import type { Metadata } from "next";
import { Suspense } from "react";
import { BalancesReport } from "@/components/BalancesReport";
import { PortalPage } from "@/components/PortalPage";
import { ReportTabs } from "@/components/ReportTabs";
import { financeReports } from "@/content/finance";

const copy = financeReports.balances;
const BASE = "/portal/bursar/reports";

export const metadata: Metadata = { title: copy.title };

export default function BursarBalancesPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      <ReportTabs base={BASE} />
      <Suspense>
        <BalancesReport base={`${BASE}/balances`} linkStudents />
      </Suspense>
    </PortalPage>
  );
}
