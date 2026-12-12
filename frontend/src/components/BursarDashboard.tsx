"use client";

import { bursarPortal as copy, portalHome as home, studentPortal } from "@/content/portal";
import { financeApi, getAnnouncements } from "@/lib/api";
import { formatCents, formatMoney } from "@/lib/money";
import { monthStart, paymentTotals, schoolToday } from "@/lib/payments";
import { hintFrom } from "@/lib/portalHints";
import { useApi } from "@/lib/useApi";
import { nextStep, useSetupProgress } from "@/lib/useSetupProgress";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { AnnouncementPreview } from "./AnnouncementPreview";
import { AsyncView } from "./AsyncView";
import { DashboardCard } from "./DashboardCard";
import { FeeSetupSteps } from "./FeeSetupSteps";
import { GlanceStat } from "./GlanceStat";
import { PortalWelcome } from "./PortalWelcome";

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

/**
 * Bursar home, in the order a bursar's day runs:
 * 1. Today at a glance: money in today, spending this month (and receipts to chase), this
 *    term's open invoices, and school-wide news. Each figure links to the page behind it.
 * 2. Where this term's fee setup stands. Its steps link to fee items, term fees, optional
 *    items and invoice generation, so those need no tiles of their own.
 * 3. The four daily jobs. Everything else is one tap away in the sidebar; the home page does
 *    not repeat it (owner decision, 2026-12-10).
 */
export function BursarDashboard() {
  const announcements = useApi(loadAnnouncements);
  const todays = useApi(loadTodaysPayments);
  const spending = useApi(loadMonthsSpending);
  const progress = useSetupProgress();
  const setupDone = progress.status === "ready" && nextStep(progress.data) === null;
  const a = copy.actions;
  const h = copy.hints;
  const g = copy.glance;

  return (
    <div className="space-y-10">
      <PortalWelcome />

      <section aria-labelledby="home-today">
        <h2 id="home-today" className="text-2xl font-bold">{home.todayTitle}</h2>
        <div className="mt-4 space-y-4">
          <ul className="grid gap-4 sm:grid-cols-3">
            <li>
              <GlanceStat
                href={a.payments.href}
                label={g.receivedToday}
                value={hintFrom(todays, (list) => formatCents(paymentTotals(list).total))}
                hint={todays.status === "ready" ? h.receiptsToday(todays.data.length) : undefined}
              />
            </li>
            <li>
              <GlanceStat
                href={a.expenses.href}
                label={g.spentThisMonth}
                value={hintFrom(spending, (sum) => formatMoney(sum.open_total))}
                hint={
                  spending.status !== "ready"
                    ? undefined
                    : spending.data.open_count === 0
                      ? h.noExpensesThisMonth
                      : h.receiptsToChase(spending.data.missing_receipt_count)
                }
              />
            </li>
            <li>
              <GlanceStat
                href={a.invoices.href}
                label={g.openInvoices}
                value={hintFrom(progress, (p) => (p.term ? String(p.invoices) : "0"))}
                hint={progress.status === "ready" ? (progress.data.term?.label ?? g.noTerm) : undefined}
              />
            </li>
          </ul>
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

      <FeeSetupSteps state={progress} />

      {/* Four jobs as 2 x 2: four across beside the sidebar made ~216px tiles whose titles broke. */}
      <ActionGrid columns={2}>
        <ActionTile tone={setupDone ? "featured" : "primary"} {...a.recordPayment} />
        <ActionTile {...a.invoices} />
        <ActionTile {...a.recordExpense} />
        <ActionTile {...a.reports} />
      </ActionGrid>
    </div>
  );
}
