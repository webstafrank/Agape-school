import { portalHome } from "@/content/portal";
import type { Announcement, TimetableEntry } from "@/lib/api";
import type { ApiState } from "@/lib/useApi";

/** A short status line for a home-page action tile, from data the page already loaded. */
export function hintFrom<T>(state: ApiState<T>, describe: (data: T) => string): string {
  if (state.status === "loading") return portalHome.hintLoading;
  if (state.status === "error") return portalHome.hintError;
  return describe(state.data);
}

/** Lessons on `day` (1 = Monday), optionally only one teacher's, in time order. */
export function lessonsOn(entries: TimetableEntry[], day: number, teacher?: number): TimetableEntry[] {
  return entries
    .filter((e) => e.day === day && (teacher === undefined || e.teacher === teacher))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Announcements published in the last 7 days. */
export function newThisWeek(items: Announcement[], now: Date = new Date()): number {
  const since = now.getTime() - WEEK_MS;
  return items.filter((a) => new Date(a.published_at).getTime() >= since).length;
}
