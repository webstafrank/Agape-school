import type { AcademicSection } from "@/content/academics";
import { academicsOverview } from "@/content/academics";
import { cardClass, eyebrowClass } from "@/lib/styles";

/** Key facts about one school section (levels, ages, curriculum, number of learning areas). */
export function AcademicsGlance({ section }: { section: AcademicSection }) {
  const g = academicsOverview.sectionPage.glance;
  const facts = [
    { label: g.levels, value: section.levels },
    // "Ages 4–5" in the eyebrow; here the row label already says "Ages".
    { label: g.ages, value: section.ages.replace(/^Ages\s+/, "") },
    { label: g.curriculum, value: g.curriculumValue },
    { label: g.areas, value: String(section.learningAreas.length) },
  ];
  return (
    <aside aria-labelledby="glance-heading" className={`${cardClass} relative overflow-hidden`}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent-400" />
      <h2 id="glance-heading" className={`${eyebrowClass} text-accent-700`}>
        {g.heading}
      </h2>
      <dl className="mt-5 divide-y divide-surface-border">
        {facts.map((f) => (
          <div key={f.label} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <dt className="text-sm font-semibold text-ink-muted">{f.label}</dt>
            <dd className="text-right font-display text-lg font-bold text-primary-900">{f.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
