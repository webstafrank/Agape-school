"use client";

import { bursarPortal as copy, portalHome as home, studentPortal } from "@/content/portal";
import { getAnnouncements, type StaffDetails } from "@/lib/api";
import { hintFrom, newThisWeek } from "@/lib/portalHints";
import { useApi } from "@/lib/useApi";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { AnnouncementPreview } from "./AnnouncementPreview";
import { AsyncView } from "./AsyncView";
import { DashboardCard } from "./DashboardCard";
import { PortalWelcome } from "./PortalWelcome";
import { useSchoolProfile } from "./PortalProfile";
import { usePortalUser } from "./PortalShell";

const loadAnnouncements = () => getAnnouncements();

/**
 * Bursar home: who you are, what you can do, and school-wide news. Finance tiles
 * (fees, payments, expenses, reports) join the action grid as each one ships.
 */
export function BursarDashboard() {
  const user = usePortalUser();
  const announcements = useApi(loadAnnouncements);
  const profile = useSchoolProfile();
  const a = copy.actions;
  const h = copy.hints;
  const phone = profile.status === "ready" ? (profile.data.details as StaffDetails | undefined)?.phone : undefined;

  return (
    <div className="space-y-10">
      <PortalWelcome />

      <ActionGrid columns={2}>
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
