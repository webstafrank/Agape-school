"use client";

import type { ReactNode } from "react";
import { bursarPortal, portalLayout, profilePage as copy } from "@/content/portal";
import type { AdminDetails, SchoolProfile, StaffDetails, StudentDetails } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { AsyncView } from "./AsyncView";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { ContactForm } from "./ContactForm";
import { InitialsBadge } from "./InitialsBadge";
import { useSchoolProfile } from "./PortalProfile";

function Card({ id, title, lead, wide, children }: { id: string; title: string; lead?: string; wide?: boolean; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className={`rounded-2xl border border-surface-border bg-surface-muted p-6 ${wide ? "lg:col-span-2" : ""}`}
    >
      <h2 id={id} className="text-xl font-bold">{title}</h2>
      {lead && <p className="mt-1 text-sm text-ink-muted">{lead}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Label/value pairs; a missing value reads "Not recorded" rather than leaving a gap. */
function Details({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-surface-border">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-sm font-bold text-primary-900">{label}</dt>
          <dd className="break-words text-ink">
            {value === "" || value === null || value === undefined ? (
              <span className="text-ink-muted">{copy.notSet}</span>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Who this is, at a glance: initials, name, role, ID, and class (students) or class-teacher role (staff). */
function ProfileHeader({ profile }: { profile: SchoolProfile }) {
  const idLabel = profile.role === "admin" ? copy.personal.username : portalLayout.idLabel[profile.role];
  let place: string | null = null;
  if (profile.role === "student") place = profile.school_class ? `${profile.school_class.name} · ${profile.school_class.grade_label}` : portalLayout.noClassShort;
  if (profile.role === "staff" && profile.class_teacher_of?.length) place = portalLayout.classTeacherOf(profile.class_teacher_of.map((c) => c.name).join(", "));
  if (profile.role === "bursar") place = bursarPortal.summary.office;
  return (
    <section aria-label={copy.headerLabel} className="flex flex-col gap-5 rounded-3xl bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 p-6 text-ink-inverse shadow-sm sm:flex-row sm:items-center sm:p-8 lg:col-span-2">
      <span className="self-start rounded-full ring-4 ring-primary-700 sm:self-center">
        <InitialsBadge name={profile.name} size="lg" />
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="break-words font-display text-2xl font-bold text-ink-inverse sm:text-3xl">{profile.name}</span>
          <span className="rounded-full bg-accent-300 px-3 py-0.5 text-sm font-bold text-primary-950">{copy.roleBadge[profile.role]}</span>
        </p>
        <p className="mt-2 text-primary-100">
          {idLabel} <strong className="whitespace-nowrap text-ink-inverse">{profile.username}</strong>
          {place && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-accent-300">{place}</span>
            </>
          )}
        </p>
        {profile.date_joined && <p className="mt-1 text-sm text-primary-100">{copy.memberSince(formatDate(profile.date_joined))}</p>}
      </div>
    </section>
  );
}

function OfficeNote({ children }: { children: string }) {
  return (
    <p role="note" className="rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-primary-900 lg:col-span-2">
      {children}
    </p>
  );
}

function StudentProfile({ profile }: { profile: SchoolProfile }) {
  const details = profile.details as StudentDetails | undefined;
  const cls = profile.school_class;
  return (
    <>
      <Card id="profile-personal" title={copy.personal.title}>
        <Details
          rows={[
            [copy.personal.name, profile.name],
            [copy.personal.admissionNo, profile.username],
            [copy.personal.dateOfBirth, details?.date_of_birth ? formatDate(details.date_of_birth) : ""],
          ]}
        />
      </Card>
      <Card id="profile-class" title={copy.school.title}>
        {cls ? (
          <Details
            rows={[
              [copy.school.className, cls.name],
              [copy.school.level, cls.grade_label],
              [copy.school.section, copy.school.sections[cls.section] ?? cls.section],
              [copy.school.classTeacher, cls.class_teacher_name ?? ""],
            ]}
          />
        ) : (
          <p className="text-ink-muted">{copy.school.noClass}</p>
        )}
      </Card>
      <Card id="profile-guardian" title={copy.guardian.title} wide>
        <Details
          rows={[
            [copy.guardian.name, details?.guardian_name ?? ""],
            [copy.guardian.phone, details?.guardian_phone ?? ""],
          ]}
        />
      </Card>
      <OfficeNote>{copy.officeNote}</OfficeNote>
    </>
  );
}

function Contact({ profile, onSaved }: { profile: SchoolProfile; onSaved: () => void }) {
  const phone = (profile.details as StaffDetails | AdminDetails | undefined)?.phone ?? "";
  return (
    <Card id="profile-contact" title={copy.contact.title} lead={copy.contact.lead}>
      <ContactForm email={profile.email ?? ""} phone={phone} onSaved={onSaved} />
    </Card>
  );
}

function StaffProfile({ profile, onSaved }: { profile: SchoolProfile; onSaved: () => void }) {
  const details = profile.details as StaffDetails | undefined;
  const byClass = new Map<string, string[]>();
  for (const a of profile.assignments ?? []) byClass.set(a.class_name, [...(byClass.get(a.class_name) ?? []), a.subject_name]);
  const leads = profile.class_teacher_of ?? [];
  return (
    <>
      <Contact profile={profile} onSaved={onSaved} />
      <Card id="profile-office" title={copy.personal.title}>
        <Details
          rows={[
            [copy.personal.name, profile.name],
            [copy.personal.staffId, profile.username],
            [copy.staff.staffNumber, details?.staff_number ?? ""],
          ]}
        />
      </Card>
      <Card id="profile-teaching" title={copy.teaching.title} wide>
        {byClass.size === 0 && leads.length === 0 ? (
          <p className="text-ink-muted">{copy.teaching.none}</p>
        ) : (
          <>
            {leads.length > 0 && (
              <p className="mb-4">
                <span className="font-bold text-primary-900">{copy.teaching.classTeacherOf}:</span>{" "}
                {leads.map((c) => c.name).join(", ")}
              </p>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[...byClass].map(([className, subjects]) => (
                <li key={className} className="rounded-xl bg-surface p-4 shadow-sm">
                  <h3 className="font-bold">{className}</h3>
                  <p className="text-sm text-ink-muted">{subjects.join(", ")}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <OfficeNote>{copy.officeNoteStaff}</OfficeNote>
    </>
  );
}

function BursarProfile({ profile, onSaved }: { profile: SchoolProfile; onSaved: () => void }) {
  const details = profile.details as StaffDetails | undefined;
  return (
    <>
      <Contact profile={profile} onSaved={onSaved} />
      <Card id="profile-office" title={copy.personal.title}>
        <Details
          rows={[
            [copy.personal.name, profile.name],
            [copy.personal.staffId, profile.username],
            [bursarPortal.summary.staffNumber, details?.staff_number ?? ""],
          ]}
        />
      </Card>
      <OfficeNote>{copy.officeNoteBursar}</OfficeNote>
    </>
  );
}

function AdminProfile({ profile, onSaved }: { profile: SchoolProfile; onSaved: () => void }) {
  return (
    <>
      <Contact profile={profile} onSaved={onSaved} />
      <Card id="profile-account" title={copy.personal.title}>
        <Details
          rows={[
            [copy.personal.name, profile.name],
            [copy.personal.username, profile.username],
          ]}
        />
      </Card>
    </>
  );
}

/**
 * The signed-in user's own profile: identity header, their details, and the
 * actions they may take on it. Staff, admins and the bursar edit their own email and phone;
 * students' details are read-only (the office keeps a child's records). Everyone
 * can change their password.
 */
export function ProfileView() {
  const profile = useSchoolProfile();
  return (
    <AsyncView state={profile} reload={profile.reload}>
      {(p) => (
        <div className="grid gap-6 lg:grid-cols-2">
          <ProfileHeader profile={p} />
          {p.role === "student" && <StudentProfile profile={p} />}
          {p.role === "staff" && <StaffProfile profile={p} onSaved={profile.reload} />}
          {p.role === "admin" && <AdminProfile profile={p} onSaved={profile.reload} />}
          {p.role === "bursar" && <BursarProfile profile={p} onSaved={profile.reload} />}
          <div className="rounded-2xl border border-surface-border bg-surface p-6 lg:col-span-2 lg:max-w-xl">
            <ChangePasswordForm username={p.username} />
          </div>
        </div>
      )}
    </AsyncView>
  );
}
