import type { Metadata } from "next";
import { Suspense } from "react";
import { CashbookReport } from "@/components/CashbookReport";
import { PortalFrame } from "@/components/PortalFrame";
import { PortalShell } from "@/components/PortalShell";
import { ReportTabs } from "@/components/ReportTabs";
import { financeReports } from "@/content/finance";
import { adminPortal } from "@/content/portal";

const copy = financeReports.cashbook;
const BASE = "/portal/admin/finance";

export const metadata: Metadata = { title: copy.title };

/** Read only: no links into the bursar's pages, and the API refuses every admin write anyway. */
export default function AdminFinancePage() {
  return (
    <PortalShell role="admin">
      <PortalFrame eyebrow={financeReports.admin.eyebrow} nav={adminPortal.nav} title={copy.title} lead={copy.lead}>
        <p className="mb-4 text-sm font-semibold text-ink-muted print:hidden">{financeReports.admin.readOnly}</p>
        <ReportTabs base={BASE} />
        <Suspense>
          <CashbookReport base={BASE} linkReceipts={false} />
        </Suspense>
      </PortalFrame>
    </PortalShell>
  );
}
