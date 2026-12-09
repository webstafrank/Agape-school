"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { adminPortal, bursarPortal, portalHome as home, portalLayout, profilePage, type PortalRole } from "@/content/portal";
import type { SchoolProfile, StaffDetails } from "@/lib/api";
import { AsyncView } from "./AsyncView";
import { InitialsBadge } from "./InitialsBadge";
import { PortalIcon } from "./PortalIcon";
import { usePortalUser } from "./PortalShell";
import { useSchoolProfile } from "./PortalProfile";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-ink-muted">{label}:</dt>
      <dd className="font-semibold text-primary-900">{value || profilePage.notSet}</dd>
    </div>
  );
}

function StudentLines({ p }: { p: SchoolProfile }) {
  const cls = p.school_class;
  if (!cls) return <p className="text-ink-muted">{profilePage.school.noClass}</p>;
  return (
    <>
      <p className="font-display text-lg font-bold text-primary-900">
        {cls.name} · {cls.grade_label}
      </p>
      <dl className="mt-2 space-y-1 text-sm">
        <Row label={home.summary.section} value={profilePage.school.sections[cls.section] ?? cls.section} />
        <Row label={home.summary.classTeacher} value={cls.class_teacher_name ?? ""} />
      </dl>
    </>
  );
}

function StaffLines({ p }: { p: SchoolProfile }) {
  const leads = (p.class_teacher_of ?? []).map((c) => c.name);
  const byClass = new Map<string, string[]>();
  for (const a of p.assignments ?? []) byClass.set(a.class_name, [...(byClass.get(a.class_name) ?? []), a.subject_name]);
  if (leads.length === 0 && byClass.size === 0) return <p className="text-ink-muted">{profilePage.teaching.none}</p>;
  return (
    <dl className="space-y-1 text-sm">
      {leads.length > 0 && <Row label={home.summary.classTeacherOf} value={leads.join(", ")} />}
      {[...byClass].map(([cls, subjects]) => (
        <Row key={cls} label={cls} value={subjects.join(", ")} />
      ))}
    </dl>
  );
}

function BursarLines({ p }: { p: SchoolProfile }) {
  const details = p.details as StaffDetails | undefined;
  return (
    <>
      <p className="font-display text-lg font-bold text-primary-900">{bursarPortal.summary.office}</p>
      <dl className="mt-2 space-y-1 text-sm">
        <Row label={bursarPortal.summary.staffNumber} value={details?.staff_number ?? ""} />
        <Row label={bursarPortal.summary.phone} value={details?.phone ?? ""} />
      </dl>
    </>
  );
}

function AdminLines({ p }: { p: SchoolProfile }) {
  const details = p.details as StaffDetails | undefined;
  return (
    <>
      <p className="font-display text-lg font-bold text-primary-900">{adminPortal.summary.office}</p>
      {/* The API sends admins their phone only (no staff number). */}
      <dl className="mt-2 space-y-1 text-sm">
        <Row label={adminPortal.summary.phone} value={details?.phone ?? ""} />
      </dl>
    </>
  );
}

const LINES: Record<PortalRole, (props: { p: SchoolProfile }) => ReactNode> = {
  student: StudentLines,
  staff: StaffLines,
  bursar: BursarLines,
  admin: AdminLines,
};

/**
 * Who you are at school, at a glance: initials, name, ID, and class (students)
 * or classes taught (staff), or the finance office (bursar). Date of birth and
 * guardian stay on "My profile".
 */
export function ProfileSummary() {
  const user = usePortalUser();
  const profile = useSchoolProfile();
  const id = useId();
  const role = user.role as PortalRole;
  const Lines = LINES[role];
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;

  return (
    <section aria-labelledby={id} className="rounded-2xl bg-surface p-5 text-ink shadow-lg">
      <h2 id={id} className="sr-only">
        {home.summary.label}
      </h2>
      {/* On large screens the sidebar card already shows who you are. */}
      <div className="flex items-center gap-4 lg:hidden">
        <InitialsBadge name={name} size="lg" />
        <div className="min-w-0">
          <p className="break-words font-display text-lg font-bold text-primary-900">{name}</p>
          <p className="text-sm text-ink-muted">
            {portalLayout.idLabel[role]} <span className="whitespace-nowrap font-semibold text-ink">{user.username}</span>
          </p>
        </div>
      </div>
      <div className="mt-4 border-t border-surface-border pt-4 lg:mt-0 lg:border-t-0 lg:pt-0">
        <AsyncView state={profile} reload={profile.reload}>
          {(p) => <Lines p={p} />}
        </AsyncView>
      </div>
      <Link
        href={`/portal/${role}/profile`}
        className="mt-4 inline-flex items-center gap-1.5 font-bold text-primary-700 hover:underline"
      >
        {home.myProfile}
        <PortalIcon name="arrow" className="h-4 w-4" />
      </Link>
    </section>
  );
}
