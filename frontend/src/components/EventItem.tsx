import Link from "next/link";
import type { PostSummary } from "@/lib/api";
import { dateBadge, formatEventWhen } from "@/lib/format";

/** One upcoming event as a calendar row: the date large on the left, the details beside it. */
export function EventItem({ event }: { event: PostSummary & { event_start: string } }) {
  const badge = dateBadge(event.event_start);
  return (
    <Link href={`/news/${event.slug}`} className="group flex gap-5 py-6 sm:gap-10 lg:py-8">
      <time dateTime={event.event_start} className="w-14 shrink-0 text-center sm:w-24">
        <span className="block font-display text-4xl font-extrabold leading-none text-primary-900 sm:text-6xl">{badge.day}</span>
        <span className="mt-1 block font-bold text-accent-700">{badge.month}</span>
      </time>
      <div className="min-w-0">
        <h3 className="text-xl font-bold group-hover:underline sm:text-2xl">{event.title}</h3>
        <p className="mt-1 font-semibold text-primary-700">
          {formatEventWhen(event.event_start, event.event_end)}
          {event.event_location && `, ${event.event_location}`}
        </p>
        <p className="mt-2 max-w-2xl leading-relaxed text-ink-muted">{event.summary}</p>
      </div>
    </Link>
  );
}
