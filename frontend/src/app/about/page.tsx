import type { Metadata } from "next";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { about } from "@/content/about";
import { photos } from "@/content/photos";
import { pageMetadata } from "@/lib/metadata";
import { headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: about.title, description: about.lead, path: "/about" });

export default function AboutPage() {
  return (
    <>
      <PageHeader title={about.title} lead={about.lead} photo={photos.assembly} />
      {about.draft && <DraftNotice />}

      <Section labelledBy={about.story.id}>
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-12">
          <SectionHeading id={about.story.id} title={about.story.heading} className="lg:col-span-4" />
          <Reveal className="lg:col-span-8" delay={0.1}>
            {about.story.paragraphs.map((p, i) => (
              <p
                key={p}
                className={`mt-6 leading-relaxed first:mt-0 ${i === 0 ? "text-xl text-primary-900 lg:text-2xl lg:leading-relaxed" : "text-lg text-ink-muted"}`}
              >
                {p}
              </p>
            ))}
          </Reveal>
        </div>
      </Section>

      {/* Two statements side by side with a rule between them, not two cards. */}
      <Section label="Mission and vision" tone="warm">
        <div className="grid divide-y divide-accent-300 md:grid-cols-2 md:divide-x md:divide-y-0">
          {[about.mission, about.vision].map((block) => (
            <div key={block.id} className="py-8 first:pt-0 last:pb-0 md:px-10 md:py-0 md:first:pl-0 md:last:pr-0 lg:px-16">
              <h2 id={block.id} className="text-xl font-bold text-accent-800">
                {block.heading}
              </h2>
              <p className="mt-4 font-display text-2xl font-semibold leading-snug text-primary-900 lg:text-3xl lg:leading-snug">{block.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section labelledBy={about.values.id}>
        <SectionHeading id={about.values.id} title={about.values.heading} />
        <ul className={`${headingGapClass} border-t border-surface-border`}>
          {about.values.items.map((value) => (
            <li key={value.name} className="grid gap-1 border-b border-surface-border py-6 sm:grid-cols-12 sm:items-baseline sm:gap-8 lg:py-8">
              <h3 className="text-2xl font-bold sm:col-span-4 lg:text-3xl">{value.name}</h3>
              <p className="text-lg leading-relaxed text-ink-muted sm:col-span-8">{value.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={about.welcome.id} tone="muted">
        <Reveal className="mx-auto max-w-4xl">
          <h2 id={about.welcome.id} className="text-xl font-bold text-accent-700">
            {about.welcome.heading}
          </h2>
          <blockquote className="mt-5 font-display text-2xl font-semibold leading-snug text-primary-900 sm:text-3xl sm:leading-snug lg:text-4xl lg:leading-snug">
            {about.welcome.text}
          </blockquote>
          <p className="mt-6 text-lg font-bold text-primary-900">{about.welcome.signature}</p>
        </Reveal>
      </Section>

      <AdmissionsCta />
    </>
  );
}
