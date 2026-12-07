"use client";

import { setupSteps } from "@/content/finance";
import { bursarPortal as copy, portalHome as home, studentPortal } from "@/content/portal";
import { financeApi, getAnnouncements, type StaffDetails } from "@/lib/api";
import { formatCents, formatMoney } from "@/lib/money";
import { monthStart, paymentTotals, schoolToday } from "@/lib/payments";
import { hintFrom, newThisWeek } from "@/lib/portalHints";
import { useApi } from "@/lib/useApi";
import { nextStep, pricedOfNeeded, useSetupProgress } from "@/lib/useSetupProgress";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { AnnouncementPreview } from "./AnnouncementPreview";
import { AsyncView } from "./AsyncView";
import { DashboardCard } from "./DashboardCard";
import { FeeSetupSteps } from "./FeeSetupSteps";
import { PortalWelcome } from "./PortalWelcome";
import { useSchoolProfile } from "./PortalProfile";
import { usePortalUser } from "./PortalShell";

const loadAnnouncements = () => getAnnouncements();
const loadTodaysPayments = () => {
  const today = schoolToday();
  return financeApi.payments({ date_from: today, date_to: today, voided: false });
};
/** This month's spending and receipts to chase: one count-only request, totals summed by the server. */
const loadMonthsSpending = () => {
  const today = schoolToday();
  return financeApi.expenseSummary({ date_from: monthStart(today), date_to: today });
};
const loadActiveCategories = () => financeApi.expenseCategories();

/**
 * Bursar home: who you are, where this term's fee setup stands (and the next step),
 * what you can do (money in, then money out), and school-wide news. Reports join the
 * action grid when they ship.
 */
export function BursarDashboard() {
  const user = usePortalUser();
  const announcements = useApi(loadAnnouncements);
  const todays = useApi(loadTodaysPayments);
  const spending = useApi(loadMonthsSpending);
  const categories = useApi(loadActiveCategories);
  const profile = useSchoolProfile();
  const progress = useSetupProgress();
  const next = progress.status === "ready" ? nextStep(progress.data) : null;
  const a = copy.actions;
  const h = copy.hints;
  const s = setupSteps.steps;
  const phone = profile.status === "ready" ? (profile.data.details as StaffDetails | undefined)?.phone : undefined;

  return (
    <div className="space-y-10">
      <PortalWelcome />

      <FeeSetupSteps state={progress} />

      <ActionGrid columns={3}>
        <ActionTile tone={next === "items" ? "featured" : "primary"} {...a.feeItems} hint={hintFrom(progress, (p) => s.items.status(p.activeItems))} />
        <ActionTile tone={next === "fees" ? "featured" : "primary"} {...a.fees} hint={hintFrom(progress, (p) => s.fees.status(pricedOfNeeded(p), p.gradesNeeded.length))} />
        <ActionTile {...a.optIns} hint={hintFrom(progress, (p) => s.optIns.status(p.ticks))} />
        <ActionTile tone={next === "generate" ? "featured" : "primary"} {...a.generate} hint={hintFrom(progress, (p) => s.generate.status(p.invoices, p.studentsToInvoice))} />
        <ActionTile {...a.invoices} hint={hintFrom(progress, (p) => (p.term ? setupSteps.invoicesFor(p.term.label, p.invoices) : setupSteps.noTerm))} />
        <ActionTile tone={next === null && progress.status === "ready" ? "featured" : "primary"} {...a.recordPayment} hint={hintFrom(todays, (list) => h.receiptsToday(list.length))} />
        <ActionTile {...a.payments} hint={hintFrom(todays, (list) => h.receivedToday(formatCents(paymentTotals(list).total)))} />
        <ActionTile {...a.recordExpense} hint={hintFrom(spending, (sum) => h.spentThisMonth(formatMoney(sum.open_total)))} />
        <ActionTile {...a.expenses} hint={hintFrom(spending, (sum) => h.receiptsToChase(sum.missing_receipt_count))} />
        <ActionTile {...a.expenseCategories} hint={hintFrom(categories, (list) => h.activeCategories(list.length))} />
        <ActionTile {...a.reports} hint={h.reports} />
        <ActionTile {...a.balances} hint={h.balances} />
        <ActionTile
          tone="accent"
          {...a.announcements}
          hint={hintFrom(announcements, (items) => h.newThisWeek(newThisWeek(items)))}
        />
        <ActionTile {...a.profile} hint={profile.status === "ready" && !phone ? h.addPhone : h.staffId(user.username)} />
      </ActionGrid>

      <section aria-labelledby="home-today">
        <h2 id="home-today" className="text-2xl font-bold">{home.todayTitle}</h2>
        <div className="mt-4">
          <DashboardCard
            id="card-announcements"
            title={studentPortal.announcements.cardTitle}
            href={a.announcements.href}
            linkLabel={copy.announcements.title}
          >
            <AsyncView state={announcements} reload={announcements.reload}>
              {(items) => <AnnouncementPreview items={items} />}
            </AsyncView>
          </DashboardCard>
        </div>
      </section>
    </div>
  );
}
