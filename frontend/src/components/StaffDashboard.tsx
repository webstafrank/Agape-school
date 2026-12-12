"use client";

import Link from "next/link";
import { portalHome as home, staffPortal as copy, studentPortal } from "@/content/portal";
import { getAnnouncements, getClasses, getTimetable, type StaffDetails } from "@/lib/api";
import { schoolWeekday } from "@/lib/format";
import { hintFrom, lessonsOn } from "@/lib/portalHints";
import { useApi } from "@/lib/useApi";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { PortalIcon } from "./PortalIcon";
import { AnnouncementPreview } from "./AnnouncementPreview";
import { AsyncView } from "./AsyncView";
import { DashboardCard } from "./DashboardCard";
import { PortalWelcome } from "./PortalWelcome";
import { useSchoolProfile } from "./PortalProfile";
import { usePortalUser } from "./PortalShell";
import { LessonList } from "./StudentTimetable";

const loadClasses = () => getClasses();
const loadTimetable = () => getTimetable();
const loadAnnouncements = () => getAnnouncements();

/** Staff home: who you are, what you can do (with class + subject shortcuts), and today at a glance. */
export function StaffDashboard() {
  const user = usePortalUser();
  const classes = useApi(loadClasses);
  const timetable = useApi(loadTimetable);
  const announcements = useApi(loadAnnouncements);
  const profile = useSchoolProfile();
  const lead = profile.status === "ready" ? profile.data.class_teacher_of?.[0] : undefined;
  const today = schoolWeekday();
  const a = copy.actions;
  const h = copy.hints;

  return (
    <div className="space-y-10">
      <PortalWelcome />

      <ActionGrid columns={2}>
        <ActionTile
          tone="featured"
          className="sm:col-span-2"
          {...a.results}
          hint={hintFrom(classes, (list) => {
            const subjects = list.reduce((n, c) => n + c.my_subjects.length, 0);
            return subjects === 0 ? h.noTeaching : h.teaching(subjects, list.filter((c) => c.my_subjects.length).length);
          })}
        >
          <section aria-labelledby="home-classes" className="rounded-2xl bg-primary-900 p-4">
            <h4 id="home-classes" className="text-sm font-bold uppercase tracking-widest text-accent-300">
              {copy.classes.cardTitle}
            </h4>
            <AsyncView state={classes} reload={classes.reload}>
              {(list) =>
                list.length === 0 ? (
                  <p className="mt-2 text-primary-100">{copy.classes.empty}</p>
                ) : (
                  <ul className="mt-3 grid gap-4 md:grid-cols-2">
                    {list.map((cls) => (
                      <li key={cls.id}>
                        <p className="font-bold text-ink-inverse">
                          {cls.name}{" "}
                          <span className="text-sm font-normal text-primary-100">
                            {cls.grade_label} · {copy.classes.students(cls.students.length)}
                          </span>
                        </p>
                        {cls.my_subjects.length === 0 ? (
                          <p className="mt-1 text-sm font-semibold text-accent-300">{copy.classes.classTeacher}</p>
                        ) : (
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {cls.my_subjects.map((s) => (
                              <li key={s.id}>
                                <Link
                                  href={`/portal/staff/results?class=${cls.id}&subject=${s.id}`}
                                  aria-label={copy.enterResultsFor(s.name, cls.name)}
                                  className="relative z-10 inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-sm font-bold text-primary-900 hover:bg-accent-100"
                                >
                                  {s.name}
                                  <PortalIcon name="arrow" className="h-4 w-4" />
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                )
              }
            </AsyncView>
          </section>
        </ActionTile>
        <ActionTile
          tone="accent"
          {...a.announcements}
          hint={hintFrom(announcements, (items) => h.posted(items.filter((n) => n.is_mine).length))}
        />
        <ActionTile
          {...a.profile}
          hint={
            profile.status === "ready" && !(profile.data.details as StaffDetails | undefined)?.phone
              ? h.addPhone
              : lead
                ? h.classTeacherOf(lead.name)
                : h.staffId(user.username)
          }
        />
      </ActionGrid>

      <section aria-labelledby="home-today">
        <h2 id="home-today" className="text-2xl font-bold">{home.todayTitle}</h2>
        {/* Stacked, lessons as tiles: two side-by-side cards of very different heights left a hole. */}
        <div className="mt-4 space-y-6">
          <DashboardCard id="card-today" title={copy.today.cardTitle}>
            <AsyncView state={timetable} reload={timetable.reload}>
              {(entries) => {
                if (today > 5) return <p className="text-ink-muted">{copy.today.weekend}</p>;
                const mine = lessonsOn(entries, today, user.id);
                if (mine.length === 0) return <p className="text-ink-muted">{copy.today.none}</p>;
                return <LessonList lessons={mine} showClass layout="grid" />;
              }}
            </AsyncView>
          </DashboardCard>

          <DashboardCard
            id="card-announcements"
            title={studentPortal.announcements.cardTitle}
            href="/portal/staff/announcements"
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
