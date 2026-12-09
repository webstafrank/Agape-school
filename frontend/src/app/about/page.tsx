import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { about } from "@/content/about";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: about.title, description: about.lead, path: "/about" });

export default function AboutPage() {
  return (
    <>
      <PageHeader title={about.title} lead={about.lead} eyebrow="Who we are" />
      {about.draft && <DraftNotice />}

      <Section labelledBy={about.story.id}>
        <div className="grid gap-10 lg:grid-cols-12">
          <SectionHeading id={about.story.id} title={about.story.heading} className="lg:col-span-4" />
          <Reveal className="lg:col-span-8" delay={0.1}>
            {about.story.paragraphs.map((p) => (
              <p key={p} className="mt-5 text-lg leading-relaxed text-ink-muted first:mt-0 lg:text-xl lg:leading-relaxed">{p}</p>
            ))}
          </Reveal>
        </div>
      </Section>

      <Section label="Mission and vision" tone="muted">
        <div className={`grid ${gridGapClass} md:grid-cols-2`}>
          {[about.mission, about.vision].map((block, i) => (
            <Reveal key={block.heading} delay={i * 0.1} className="h-full">
              <div className={`${cardClass} relative h-full overflow-hidden sm:p-10`}>
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-accent-400" />
                <h2 id={block.id} className="text-2xl font-bold sm:text-3xl">{block.heading}</h2>
                <p className="mt-4 text-lg leading-relaxed text-ink-muted">{block.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section labelledBy={about.values.id}>
        <SectionHeading id={about.values.id} title={about.values.heading} />
        <ul className={`${headingGapClass} grid ${gridGapClass} sm:grid-cols-2 lg:grid-cols-3`}>
          {about.values.items.map((value, i) => (
            <li key={value.name}>
              <Reveal delay={i * 0.06} className="h-full">
                <div className={`${cardClass} h-full`}>
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-100 font-display text-lg font-bold text-accent-800"
                  >
                    {value.name.charAt(0)}
                  </span>
                  <h3 className="mt-5 text-xl font-bold">{value.name}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{value.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={about.welcome.id} tone="dark" width="narrow">
        <SectionHeading id={about.welcome.id} title={about.welcome.heading} tone="dark" />
        <Reveal className={headingGapClass} delay={0.1}>
          <blockquote className="border-l-4 border-accent-400 pl-6 font-display text-xl leading-relaxed text-primary-50 sm:text-2xl sm:leading-relaxed">
            {about.welcome.text}
          </blockquote>
          <p className="mt-6 pl-7 font-bold text-accent-300">— {about.welcome.signature}</p>
        </Reveal>
      </Section>

      <AdmissionsCta />
    </>
  );
}
