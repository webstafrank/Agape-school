import Link from "next/link";
import { academicSections, academicsOverview, type AcademicSection } from "@/content/academics";
import { PagePhoto } from "./PagePhoto";

function Stage({ section, n, here }: { section: AcademicSection; n: number; here: boolean }) {
  const j = academicsOverview.sectionPage.journey;
  return (
    <>
      {/* The current stage's photo already leads the page, so here it is a plain gold tile. */}
      <span className={`relative flex aspect-video w-32 shrink-0 items-center justify-center overflow-hidden rounded-2xl md:w-full ${here ? "bg-accent-400" : "bg-primary-100"}`}>
        {here ? (
          <span aria-hidden="true" className="font-display text-5xl font-extrabold text-primary-950 md:text-8xl">
            {n}
          </span>
        ) : (
          <PagePhoto photo={section.photo} sizes="(min-width: 768px) 31vw, 128px" />
        )}
      </span>
      <span className="block min-w-0">
        <span className="block font-bold text-accent-700">{here ? j.current : j.stage(n)}</span>
        <h3 className="mt-1 text-xl font-bold group-hover:underline md:text-2xl">{section.name}</h3>
        <span className="mt-1 block text-ink-muted">
          {section.levels}, {section.ages.toLowerCase()}
        </span>
      </span>
    </>
  );
}

/**
 * The three school sections in order, with the current one marked "You are here" and the other two
 * linking to their pages, so a parent can walk the whole journey from any stage. Three
 * across from md; a list with small photos on phones.
 */
export function AcademicsJourney({ current }: { current: string }) {
  const layout = "flex items-center gap-4 md:flex-col md:items-stretch";
  return (
    <ol className="grid gap-5 md:grid-cols-3 md:gap-8">
      {academicSections.map((s, i) => (
        <li key={s.slug}>
          {s.slug === current ? (
            <div aria-current="page" className={layout}>
              <Stage section={s} n={i + 1} here />
            </div>
          ) : (
            <Link href={`/academics/${s.slug}`} className={`group rounded-2xl ${layout}`}>
              <Stage section={s} n={i + 1} here={false} />
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
}
