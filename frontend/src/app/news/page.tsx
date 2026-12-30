import type { Metadata } from "next";
import { EmptyState } from "@/components/EmptyState";
import { EventItem } from "@/components/EventItem";
import { PageHeader } from "@/components/PageHeader";
import { PostCard } from "@/components/PostCard";
import { Reveal } from "@/components/Reveal";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { news } from "@/content/news";
import { photos } from "@/content/photos";
import { getPosts, type PostSummary } from "@/lib/api";
import { pageMetadata } from "@/lib/metadata";
import { gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: news.title, description: news.lead, path: "/news" });

// Regenerate at most once a minute so new posts appear without a redeploy.
export const revalidate = 60;

type UpcomingEvent = PostSummary & { event_start: string };

function splitPosts(posts: PostSummary[], now: number) {
  const upcoming = posts
    .filter((p): p is UpcomingEvent => p.kind === "event" && p.event_start !== null)
    .filter((p) => new Date(p.event_end ?? p.event_start).getTime() >= now)
    .sort((a, b) => a.event_start.localeCompare(b.event_start));
  const upcomingSlugs = new Set(upcoming.map((p) => p.slug));
  const latest = posts.filter((p) => !upcomingSlugs.has(p.slug));
  return { upcoming, latest };
}

/** Fetches and groups posts; null if the API is unreachable. */
async function loadNews() {
  try {
    return splitPosts(await getPosts(), Date.now());
  } catch {
    // Backend unreachable: show a friendly message instead of failing the page.
    return null;
  }
}

export default async function NewsPage() {
  const sections = await loadNews();

  return (
    <>
      <PageHeader title={news.title} lead={news.lead} photo={photos.football} />

      {sections === null ? (
        <Section label={news.title}>
          <EmptyState role="alert">{news.unavailable}</EmptyState>
        </Section>
      ) : (
        <NewsSections {...sections} />
      )}
    </>
  );
}

function NewsSections({ upcoming, latest }: ReturnType<typeof splitPosts>) {
  return (
    <>
      <Section labelledBy={news.upcoming.id}>
        <SectionHeading id={news.upcoming.id} title={news.upcoming.heading} />
        <div className={headingGapClass}>
          {upcoming.length === 0 ? (
            <EmptyState>{news.upcoming.empty}</EmptyState>
          ) : (
            <ul className="border-t border-surface-border">
              {upcoming.map((event) => (
                <li key={event.slug} className="border-b border-surface-border">
                  <EventItem event={event} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section labelledBy={news.latest.id} tone="muted">
        <SectionHeading id={news.latest.id} title={news.latest.heading} />
        <div className={headingGapClass}>
          {latest.length === 0 ? (
            <EmptyState>{news.latest.empty}</EmptyState>
          ) : (
            <ul className={`grid ${gridGapClass} sm:grid-cols-2 lg:grid-cols-3`}>
              {latest.map((post, i) => (
                <li key={post.slug} className={i === 0 ? "sm:col-span-2 lg:col-span-3" : ""}>
                  <Reveal delay={(i % 3) * 0.08} className="h-full">
                    <PostCard post={post} featured={i === 0} />
                  </Reveal>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <AdmissionsCta />
    </>
  );
}
