import type { Metadata } from "next";
import { AcademicsNav } from "@/components/AcademicsNav";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionCard } from "@/components/SectionCard";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview } from "@/content/academics";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: academicsOverview.title, description: academicsOverview.lead, path: "/academics" });

export default function AcademicsPage() {
  return (
    <>
      <PageHeader title={academicsOverview.title} lead={academicsOverview.lead} eyebrow="Learning at Agape" />
      <AcademicsNav />
      {academicsOverview.draft && <DraftNotice />}

      <Section labelledBy="sections-list-heading">
        <SectionHeading id="sections-list-heading" title="Our three sections" />
        <ul className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-3`}>
          {academicSections.map((section, i) => (
            <li key={section.slug}>
              <Reveal delay={i * 0.1} className="h-full">
                <SectionCard section={section} />
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={academicsOverview.curriculum.id} tone="muted">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHeading id={academicsOverview.curriculum.id} title={academicsOverview.curriculum.heading} />
            <Reveal delay={0.05}>
              <p className={`${headingGapClass} text-lg leading-relaxed text-ink-muted`}>{academicsOverview.curriculum.text}</p>
            </Reveal>
          </div>
          <div>
            <SectionHeading id={academicsOverview.approach.id} title={academicsOverview.approach.heading} />
            <ul className={`${headingGapClass} space-y-4`}>
              {academicsOverview.approach.items.map((item, i) => (
                <li key={item.title}>
                  <Reveal delay={i * 0.06}>
                    <div className={`${cardClass} flex gap-4`}>
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-800 font-display text-sm font-bold text-accent-300"
                      >
                        {i + 1}
                      </span>
                      <div>
                        <h3 className="text-lg font-bold">{item.title}</h3>
                        <p className="mt-1 leading-relaxed text-ink-muted">{item.text}</p>
                      </div>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>
    </>
  );
}
