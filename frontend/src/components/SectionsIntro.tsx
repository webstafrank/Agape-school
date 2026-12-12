import { academicSections } from "@/content/academics";
import { sectionsIntro } from "@/content/home";
import { gridGapClass, headingGapClass } from "@/lib/styles";
import { Reveal } from "./Reveal";
import { Section } from "./Section";
import { SectionCard } from "./SectionCard";
import { SectionHeading } from "./SectionHeading";

export function SectionsIntro() {
  return (
    <Section labelledBy="sections-heading">
      <SectionHeading id="sections-heading" title={sectionsIntro.heading} lead={sectionsIntro.lead} />
      <ul className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-3`}>
        {academicSections.map((section, i) => (
          <li key={section.slug}>
            <Reveal delay={i * 0.12} className="h-full">
              <SectionCard section={section} />
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
