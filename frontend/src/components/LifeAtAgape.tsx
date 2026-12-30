import Link from "next/link";
import { lifeAtAgape, type Slide } from "@/content/slides";
import { arrowLinkClass, headingGapClass } from "@/lib/styles";
import { MediaSlider } from "./MediaSlider";
import { Reveal } from "./Reveal";
import { Section } from "./Section";
import { SectionHeading } from "./SectionHeading";

/** The school's photos: approved gallery photos, or stills from the school's clips when there are none. */
export function LifeAtAgape({ slides = lifeAtAgape.slides }: { slides?: Slide[] }) {
  return (
    <Section labelledBy="life-heading" className="overflow-x-clip">
      <SectionHeading
        id="life-heading"
        title={lifeAtAgape.heading}
        lead={lifeAtAgape.lead}
        action={
          <Link href={lifeAtAgape.link.href} className={`${arrowLinkClass} min-h-11`}>
            {lifeAtAgape.link.label} <span aria-hidden="true">→</span>
          </Link>
        }
      />
      <Reveal className={headingGapClass} delay={0.1}>
        <MediaSlider slides={slides} label={lifeAtAgape.heading} />
      </Reveal>
    </Section>
  );
}
