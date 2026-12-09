import { homeHero } from "@/content/home";
import { lifeAtAgape, type Slide } from "@/content/slides";
import { headingGapClass } from "@/lib/styles";
import { MediaSlider } from "./MediaSlider";
import { Reveal } from "./Reveal";
import { Section } from "./Section";
import { SectionHeading } from "./SectionHeading";

/** First section under the hero; the hero's scroll cue jumps here. */
export function LifeAtAgape({ slides = lifeAtAgape.slides }: { slides?: Slide[] }) {
  return (
    <Section id={homeHero.scrollCue.target} labelledBy="life-heading" tone="muted">
      <SectionHeading id="life-heading" title={lifeAtAgape.heading} lead={lifeAtAgape.lead} />
      <Reveal className={headingGapClass} delay={0.1}>
        <MediaSlider slides={slides} label={lifeAtAgape.heading} />
      </Reveal>
    </Section>
  );
}
