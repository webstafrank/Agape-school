import { academicSections } from "@/content/academics";
import { sectionsIntro } from "@/content/home";
import { headingGapClass, railClass, railItemClass } from "@/lib/styles";
import { Section } from "./Section";
import { SectionCard } from "./SectionCard";
import { SectionHeading } from "./SectionHeading";

/** The three school sections: three tall photos side by side, or a swipe rail on phones. */
export function SectionsIntro() {
  return (
    <Section labelledBy="sections-heading">
      <SectionHeading id="sections-heading" title={sectionsIntro.heading} lead={sectionsIntro.lead} />
      {/* No scroll reveal on the cards: in the rail, the ones off to the side would stay invisible. */}
      <ul className={`${headingGapClass} ${railClass}`}>
        {academicSections.map((section) => (
          <li key={section.slug} className={railItemClass}>
            <SectionCard section={section} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
