import type { Metadata } from "next";
import Link from "next/link";
import { AcademicsNav } from "@/components/AcademicsNav";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Section } from "@/components/Section";
import { SectionCard } from "@/components/SectionCard";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview } from "@/content/academics";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, ctaAccent, ctaOnDark, gridGapClass, headingGapClass, stepBadgeClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: academicsOverview.title, description: academicsOverview.lead, path: "/academics" });

export default function AcademicsPage() {
  return (
    <>
      {/* The same tall banner as the section pages; the video slot fills when the school supplies a clip. */}
      <PageHeader title={academicsOverview.title} lead={academicsOverview.lead} eyebrow="Learning at Agape" video={academicsOverview.video} tall>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Link href={academicsOverview.sectionPage.cta.href} className={ctaAccent}>
            {academicsOverview.sectionPage.cta.label}
          </Link>
          <a href="#sections" className={ctaOnDark}>
            {academicsOverview.sectionsJump}
          </a>
        </div>
      </PageHeader>
      <AcademicsNav />
      {academicsOverview.draft && <DraftNotice />}

      {/* scroll-mt: the banner's jump link lands below the sticky site header. */}
      <Section id="sections" labelledBy="sections-list-heading" className="scroll-mt-16">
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

      <Section labelledBy={academicsOverview.curriculum.id} tone="muted" width="narrow">
        <SectionHeading id={academicsOverview.curriculum.id} title={academicsOverview.curriculum.heading} />
        <Reveal delay={0.05}>
          <p className={`${headingGapClass} text-lg leading-relaxed text-ink-muted`}>{academicsOverview.curriculum.text}</p>
        </Reveal>
      </Section>

      {/* Its own section, with step cards like the admissions steps: side by side with the
          curriculum paragraph it left a tall empty column under the paragraph. */}
      <Section labelledBy={academicsOverview.approach.id}>
        <SectionHeading id={academicsOverview.approach.id} title={academicsOverview.approach.heading} />
        <ol className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-3`}>
          {academicsOverview.approach.items.map((item, i) => (
            <li key={item.title}>
              <Reveal delay={i * 0.08} className="h-full">
                <div className={`${cardClass} h-full`}>
                  <span aria-hidden="true" className={stepBadgeClass}>
                    {i + 1}
                  </span>
                  <h3 className="mt-5 text-xl font-bold">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{item.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Section>

      <AdmissionsCta joinPrevious />
    </>
  );
}
