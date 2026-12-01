import { studentPortal } from "@/content/portal";
import type { Announcement } from "@/lib/api";
import { AnnouncementMeta } from "./StudentAnnouncements";

/** The three newest announcements, title + who/when, for a portal home page. */
export function AnnouncementPreview({ items }: { items: Announcement[] }) {
  if (items.length === 0) return <p className="text-ink-muted">{studentPortal.announcements.empty}</p>;
  return (
    <ul className="space-y-3">
      {items.slice(0, 3).map((a) => (
        <li key={a.id} className="rounded-xl bg-surface px-4 py-3">
          <AnnouncementMeta a={a} />
          <p className="mt-1 font-bold text-primary-900">{a.title}</p>
        </li>
      ))}
    </ul>
  );
}
