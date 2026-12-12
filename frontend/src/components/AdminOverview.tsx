"use client";

import Link from "next/link";
import { adminPortal } from "@/content/portal";
import { API_BASE_URL, adminApi } from "@/lib/api";
import { hintFrom } from "@/lib/portalHints";
import { useApi } from "@/lib/useApi";
import { ActionGrid } from "./ActionGrid";
import { ActionTile } from "./ActionTile";
import { AsyncView } from "./AsyncView";
import { PortalWelcome } from "./PortalWelcome";

const copy = adminPortal.overview;
const a = adminPortal.actions;
const h = adminPortal.actionHints;
const load = () => adminApi.overview();

function Stat({ label, value, href, attention }: { label: string; value: number; href?: string; attention?: boolean }) {
  const body = (
    <>
      <span className={`block font-display text-4xl font-bold ${attention ? "text-accent-800" : "text-primary-900"}`}>{value}</span>
      <span className="mt-1 block text-sm font-semibold text-ink-muted">{label}</span>
      {href && attention && (
        <span className="mt-2 block text-sm font-bold text-primary-700">
          {copy.review} <span aria-hidden="true">→</span>
        </span>
      )}
    </>
  );
  const cls = `block h-full rounded-2xl p-5 ${attention ? "bg-accent-100" : "bg-surface-muted"}`;
  return href ? (
    <Link href={href} className={`${cls} transition-shadow hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function AdminOverview() {
  const state = useApi(load);
  return (
    <>
      <PortalWelcome />
      <div className="mt-10 space-y-10">
        {/* Seven tiles in two columns, every row full: the featured one takes a whole row, the other six
            three rows of two. Three or four across made ~216-300px tiles whose titles broke (measured). */}
        <ActionGrid columns={2}>
          <ActionTile
            tone="featured"
            className="sm:col-span-2"
            {...a.users}
            hint={hintFrom(state, (o) => (o.unplaced_students > 0 ? h.unplaced(o.unplaced_students) : h.people(o.students, o.staff)))}
          />
          <ActionTile tone="accent" {...a.gallery} hint={hintFrom(state, (o) => h.pendingMedia(o.pending_media))} />
          <ActionTile tone="accent" {...a.enquiries} hint={hintFrom(state, (o) => h.newEnquiries(o.new_enquiries))} />
          <ActionTile {...a.announcements} hint={h.everyone} />
          <ActionTile
            {...a.terms}
            hint={hintFrom(state, (o) => (o.current_term ? h.currentTerm(o.current_term.label, o.current_term.results_published) : h.noCurrentTerm))}
          />
          <ActionTile {...a.classes} hint={hintFrom(state, (o) => h.classes(o.classes))} />
          <ActionTile {...a.finance} hint={h.finance} />
        </ActionGrid>

        <section aria-labelledby="admin-stats">
        <h2 id="admin-stats" className="text-2xl font-bold">{adminPortal.statsTitle}</h2>
        <AsyncView state={state} reload={state.reload}>
          {(o) => (
            <>
              <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
                <li><Stat label={copy.pendingMedia} value={o.pending_media} href="/portal/admin/gallery" attention={o.pending_media > 0} /></li>
                <li><Stat label={copy.newEnquiries} value={o.new_enquiries} href="/portal/admin/enquiries" attention={o.new_enquiries > 0} /></li>
                <li><Stat label={copy.unplaced} value={o.unplaced_students} href="/portal/admin/users?role=student" attention={o.unplaced_students > 0} /></li>
                <li><Stat label={copy.students} value={o.students} href="/portal/admin/users?role=student" /></li>
                <li><Stat label={copy.staff} value={o.staff} href="/portal/admin/users?role=staff" /></li>
                <li><Stat label={copy.classes} value={o.classes} href="/portal/admin/classes" /></li>
              </ul>
              <section aria-labelledby="term-heading" className="mt-6 rounded-2xl border border-surface-border p-6">
                <h3 id="term-heading" className="text-xl font-bold">{copy.currentTerm}</h3>
                {o.current_term ? (
                  <p className="mt-2 text-ink-muted">
                    <strong className="text-primary-900">{o.current_term.label}</strong> ·{" "}
                    {o.current_term.results_published ? copy.published : copy.notPublished} ·{" "}
                    <Link href="/portal/admin/terms" className="font-bold text-primary-700 hover:underline">{adminPortal.terms.title}</Link>
                  </p>
                ) : (
                  <p className="mt-2 text-ink-muted">
                    {copy.noCurrentTerm}{" "}
                    <Link href="/portal/admin/terms" className="font-bold text-primary-700 hover:underline">{adminPortal.terms.title}</Link>
                  </p>
                )}
              </section>
            </>
          )}
        </AsyncView>
        </section>
        <p className="text-ink-muted">
          {adminPortal.djangoAdmin.text}{" "}
          <a href={`${API_BASE_URL}/admin/`} target="_blank" rel="noopener noreferrer" className="font-bold text-primary-700 hover:underline">
            {adminPortal.djangoAdmin.link} <span aria-hidden="true">↗</span>
          </a>
        </p>
      </div>
    </>
  );
}
