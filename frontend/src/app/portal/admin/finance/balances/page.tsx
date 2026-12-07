import type { Metadata } from "next";
import { Suspense } from "react";
import { BalancesReport } from "@/components/BalancesReport";
import { PortalFrame } from "@/components/PortalFrame";
import { PortalShell } from "@/components/PortalShell";
import { ReportTabs } from "@/components/ReportTabs";
import { financeReports } from "@/content/finance";
import { adminPortal } from "@/content/portal";

const copy = financeReports.balances;
const BASE = "/portal/admin/finance";

export const metadata: Metadata = { title: copy.title };

/** Read only, like the admin cashbook page. */
export default function AdminBalancesPage() {
  return (
    <PortalShell role="admin">
      <PortalFrame eyebrow={financeReports.admin.eyebrow} nav={adminPortal.nav} title={copy.title} lead={copy.lead}>
        <p className="mb-4 text-sm font-semibold text-ink-muted print:hidden">{financeReports.admin.readOnly}</p>
        <ReportTabs base={BASE} />
        <Suspense>
          <BalancesReport base={`${BASE}/balances`} linkStudents={false} />
        </Suspense>
      </PortalFrame>
    </PortalShell>
  );
}
