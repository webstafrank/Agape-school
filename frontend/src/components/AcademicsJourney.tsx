import Link from "next/link";
import { academicSections, academicsOverview } from "@/content/academics";
import { cardLinkClass, eyebrowClass, gridGapClass } from "@/lib/styles";

/**
 * The three school sections in order, with the current one marked "You are here" and the other
 * two linking to their pages. The same strip closes every section page, so a parent can walk
 * the whole journey from any stage.
 */
export function AcademicsJourney({ current }: { current: string }) {
  const j = academicsOverview.sectionPage.journey;
  return (
    <ol className={`grid ${gridGapClass} md:grid-cols-3`}>
      {academicSections.map((s, i) => {
        const here = s.slug === current;
        const body = (
          <>
            <p className={`${eyebrowClass} ${here ? "text-accent-300" : "text-accent-700"}`}>{j.stage(i + 1)}</p>
            <h3 className={`mt-2 text-2xl font-bold ${here ? "text-ink-inverse" : ""}`}>{s.name}</h3>
            <p className={`mt-1 text-sm font-semibold ${here ? "text-primary-100" : "text-ink-muted"}`}>
              {s.levels} · {s.ages}
            </p>
            {here ? (
              <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-accent-400 px-3 py-1 text-sm font-bold text-primary-950">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary-950" />
                {j.current}
              </p>
            ) : (
              <p className="mt-5 text-sm font-bold text-primary-700">
                {/* One inline run, so a wrapped name keeps the arrow on its last line. */}
                <span className="group-hover:underline">{academicsOverview.sectionPage.visit(s.name)}</span>
                <span aria-hidden="true">{"\u00a0→"}</span>
              </p>
            )}
          </>
        );
        return (
          <li key={s.slug}>
            {here ? (
              <div aria-current="page" className="h-full rounded-2xl border border-primary-800 bg-primary-900 p-6 shadow-sm sm:p-7">
                {body}
              </div>
            ) : (
              <Link href={`/academics/${s.slug}`} className={`${cardLinkClass} block h-full`}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}
