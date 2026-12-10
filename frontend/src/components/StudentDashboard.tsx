"use client";

import { portalHome as home, studentPortal as copy } from "@/content/portal";
import { getAnnouncements, getFees, getResults, getTimetable } from "@/lib/api";
import { formatScore, schoolWeekday } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { hintFrom, lessonsOn, newThisWeek } from "@/lib/portalHints";
import { groupByTerm } from "@/lib/results";
import { useApi } from "@/lib/useApi";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { AnnouncementPreview } from "./AnnouncementPreview";
import { AsyncView } from "./AsyncView";
import { DashboardCard } from "./DashboardCard";
import { LevelBadge } from "./LevelBadge";
import { PortalWelcome } from "./PortalWelcome";
import { useSchoolProfile } from "./PortalProfile";
import { FeeSummary } from "./StudentFees";
import { LessonList } from "./StudentTimetable";

const loadResults = () => getResults();
const loadTimetable = () => getTimetable();
const loadAnnouncements = () => getAnnouncements();
const loadFees = () => getFees();

/** Student home: who you are, what you can do (with live hints), and today at a glance. */
export function StudentDashboard() {
  const profile = useSchoolProfile();
  const results = useApi(loadResults);
  const timetable = useApi(loadTimetable);
  const announcements = useApi(loadAnnouncements);
  const fees = useApi(loadFees);
  const today = schoolWeekday();
  const a = copy.actions;
  const h = copy.hints;

  return (
    <div className="space-y-10">
      <PortalWelcome />

      <ActionGrid>
        <ActionTile
          tone="featured"
          className="lg:col-span-2"
          {...a.results}
          hint={hintFrom(results, (data) => {
            const latest = groupByTerm(data)[0];
            return latest ? h.average(latest.label, latest.average) : h.noResults;
          })}
        />
        <ActionTile
          tone="accent"
          {...a.timetable}
          hint={hintFrom(timetable, (entries) => {
            if (entries.length === 0) return h.noTimetable;
            if (today > 5) return h.weekend;
            return h.lessonsToday(lessonsOn(entries, today).length);
          })}
        />
        <ActionTile
          {...a.announcements}
          hint={hintFrom(announcements, (items) => h.newThisWeek(newThisWeek(items)))}
        />
        <ActionTile
          tone="accent"
          {...a.fees}
          hint={hintFrom(fees, (records) => {
            const latest = records[0];
            if (!latest) return h.noFees;
            return Number(latest.balance) <= 0 ? h.paidUp : h.balance(formatMoney(latest.balance));
          })}
        />
        <ActionTile
          {...a.profile}
          hint={
            profile.status === "ready" && profile.data.school_class
              ? h.inClass(profile.data.school_class.name)
              : h.changePassword
          }
        />
      </ActionGrid>

      <section aria-labelledby="home-today">
        <h2 id="home-today" className="text-2xl font-bold">{home.todayTitle}</h2>
        {/* Lessons full width as tiles; the other cards flow in balanced columns, so no card leaves a hole beside it. */}
        <div className="mt-4 space-y-6">
          <DashboardCard id="card-today" title={copy.timetable.cardTitle} href="/portal/student/timetable" linkLabel={copy.timetable.viewAll}>
            <AsyncView state={timetable} reload={timetable.reload}>
              {(entries) => {
                if (entries.length === 0) return <p className="text-ink-muted">{copy.timetable.empty}</p>;
                if (today > 5) return <p className="text-ink-muted">{copy.timetable.weekend}</p>;
                const lessons = lessonsOn(entries, today);
                return lessons.length ? <LessonList lessons={lessons} layout="grid" /> : <p className="text-ink-muted">{copy.timetable.noLessonsToday}</p>;
              }}
            </AsyncView>
          </DashboardCard>

          {/* Two stacks, not a row grid or CSS columns: results (long) on one side, fees and
              announcements on the other, so neither side leaves an empty slot. */}
          <div className="grid gap-6 md:grid-cols-2 md:items-start">
            <div className="space-y-6">
              <DashboardCard id="card-results" title={copy.results.cardTitle} href="/portal/student/results" linkLabel={copy.results.viewAll}>
                <AsyncView state={results} reload={results.reload}>
                  {(data) => {
                    const latest = groupByTerm(data)[0];
                    if (!latest) return <p className="text-ink-muted">{copy.results.empty}</p>;
                    return (
                      <>
                        <p className="text-ink-muted">
                          {latest.label} · {copy.results.average} <strong className="text-primary-900">{latest.average}</strong>
                        </p>
                        <ul className="mt-3 divide-y divide-surface-border">
                          {latest.results.map((r) => (
                            <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                              <span className="font-semibold text-primary-900">{r.subject_name}</span>
                              <span className="flex items-center gap-3">
                                <span className="font-bold tabular-nums">{formatScore(r.score)}</span>
                                <LevelBadge level={r.level} label={r.level_label} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    );
                  }}
                </AsyncView>
              </DashboardCard>
            </div>
            <div className="space-y-6">
              <DashboardCard id="card-fees" title={copy.fees.cardTitle} href="/portal/student/fees" linkLabel={copy.fees.viewAll}>
                <AsyncView state={fees} reload={fees.reload}>
                  {(records) => {
                    const latest = records[0];
                    if (!latest) return <p className="text-ink-muted">{copy.fees.empty}</p>;
                    return (
                      <>
                        <p className="mb-3 text-ink-muted">{latest.term_label}</p>
                        <FeeSummary fee={latest} />
                        {Number(latest.balance) <= 0 && <p className="mt-3 font-semibold text-primary-800">{copy.fees.fullyPaid}</p>}
                      </>
                    );
                  }}
                </AsyncView>
              </DashboardCard>

              <DashboardCard
                id="card-announcements"
                title={copy.announcements.cardTitle}
                href="/portal/student/announcements"
                linkLabel={copy.announcements.viewAll}
              >
                <AsyncView state={announcements} reload={announcements.reload}>
                  {(items) => <AnnouncementPreview items={items} />}
                </AsyncView>
              </DashboardCard>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
