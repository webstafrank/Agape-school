import { academicSections } from "@/content/academics";
import { sectionsIntro } from "@/content/home";
import { headingGapClass, railItemClass } from "@/lib/styles";
import { Section } from "./Section";
import { SectionCard } from "./SectionCard";
import { SectionHeading } from "./SectionHeading";
import { SwipeRail } from "./SwipeRail";

/** The three school sections: three photos side by side, or a swipe rail on phones. */
export function SectionsIntro() {
  return (
    <Section labelledBy="sections-heading">
      <SectionHeading id="sections-heading" title={sectionsIntro.heading} lead={sectionsIntro.lead} />
      {/* No scroll reveal on the cards: in the rail, the ones off to the side would stay invisible. */}
      <SwipeRail className={headingGapClass}>
        {academicSections.map((section) => (
          <li key={section.slug} className={railItemClass}>
            <SectionCard section={section} />
          </li>
        ))}
      </SwipeRail>
    </Section>
  );
}
