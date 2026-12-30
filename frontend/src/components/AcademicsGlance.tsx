import type { AcademicSection } from "@/content/academics";
import { academicsOverview } from "@/content/academics";

/** Key facts about one school section (levels, ages, curriculum, number of learning areas). */
export function AcademicsGlance({ section }: { section: AcademicSection }) {
  const g = academicsOverview.sectionPage.glance;
  const facts = [
    { label: g.levels, value: section.levels },
    // "Ages 4–5" in the header; here the row label already says "Ages".
    { label: g.ages, value: section.ages.replace(/^Ages\s+/, "") },
    { label: g.curriculum, value: g.curriculumValue },
    { label: g.areas, value: String(section.learningAreas.length) },
  ];
  return (
    <aside aria-labelledby="glance-heading">
      <h2 id="glance-heading" className="text-xl font-bold">
        {g.heading}
      </h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 border-t border-surface-border lg:block">
        {facts.map((f) => (
          <div key={f.label} className="border-b border-surface-border py-3 lg:flex lg:items-baseline lg:justify-between lg:gap-4">
            <dt className="text-ink-muted">{f.label}</dt>
            <dd className="whitespace-nowrap font-display text-lg font-bold text-primary-900 lg:text-right">{f.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
