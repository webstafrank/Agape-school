import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AcademicsGlance } from "@/components/AcademicsGlance";
import { AcademicsJourney } from "@/components/AcademicsJourney";
import { AcademicsNav } from "@/components/AcademicsNav";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { DayTimeline } from "@/components/DayTimeline";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview, getAcademicSection } from "@/content/academics";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, ctaAccent, ctaOnDark, gridGapClass, headingGapClass } from "@/lib/styles";

type Props = { params: Promise<{ section: string }> };

// Only the three known sections exist; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return academicSections.map((s) => ({ section: s.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const section = getAcademicSection((await params).section);
  if (!section) return {};
  return pageMetadata({ title: `${section.name} — Academics`, description: section.summary, path: `/academics/${section.slug}` });
}

export default async function AcademicSectionPage({ params }: Props) {
  const section = getAcademicSection((await params).section);
  if (!section) notFound();

  const copy = academicsOverview.sectionPage;

  return (
    <>
      <PageHeader title={section.name} lead={section.summary} eyebrow={`${section.levels} · ${section.ages}`} video={section.video} tall>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Link href={copy.cta.href} className={ctaAccent}>
            {copy.cta.label}
          </Link>
          <a href="#areas" className={ctaOnDark}>
            {copy.jumpLabel}
          </a>
        </div>
      </PageHeader>
      <AcademicsNav current={section.slug} />
      {academicsOverview.draft && <DraftNotice />}

      <Section labelledBy="intro-heading">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-center lg:gap-16">
          <SectionHeading id="intro-heading" title={copy.introHeading(section.name)} lead={section.intro} />
          <Reveal delay={0.1}>
            <AcademicsGlance section={section} />
          </Reveal>
        </div>
        <ul className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-3`}>
          {section.highlights.map((h, i) => (
            <li key={h.title}>
              <Reveal delay={i * 0.08} className="h-full">
                <div className={`${cardClass} relative h-full overflow-hidden`}>
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent-400" />
                  <h3 className="text-xl font-bold">{h.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{h.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      {/* scroll-mt: the banner's "See learning areas" jump lands below the sticky site header. */}
      <Section id="areas" labelledBy="areas-heading" tone="muted" className="scroll-mt-16">
        <SectionHeading id="areas-heading" title="Learning areas" />
        <ol className={`${headingGapClass} grid gap-4 sm:grid-cols-2 lg:grid-cols-3`}>
          {section.learningAreas.map((area, i) => (
            <li key={area}>
              <Reveal delay={(i % 3) * 0.06} className="h-full">
                <div className="flex h-full items-center gap-4 rounded-2xl border border-surface-border bg-surface px-5 py-4 shadow-sm">
                  <span aria-hidden="true" className="font-display text-2xl font-bold tabular-nums text-accent-700">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="font-semibold text-primary-900">{area}</span>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Section>

      {/* Heading full width; the timeline and the activities list then start together and end at
          about the same height (a short chip cloud left a dead right column at desktop width). */}
      <Section labelledBy="day-heading">
        <SectionHeading id="day-heading" title="A day at school" lead={section.dayAtSchool} />
        <div className={`${headingGapClass} grid gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16`}>
          <Reveal delay={0.05}>
            <DayTimeline moments={section.dayMoments} />
          </Reveal>
          <Reveal delay={0.1} className="lg:self-stretch">
            <div className="h-full rounded-2xl bg-accent-100 p-6 sm:p-8">
              <h3 className="text-2xl font-bold">{copy.beyondHeading}</h3>
              <ul className="mt-5 space-y-3">
                {section.activities.map((a) => (
                  <li key={a} className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3 font-semibold text-primary-900 shadow-sm">
                    <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent-400" />
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </Section>

      <Section labelledBy="journey-heading" tone="muted">
        <SectionHeading id="journey-heading" title={copy.journey.heading} lead={copy.journey.lead} />
        <div className={headingGapClass}>
          <AcademicsJourney current={section.slug} />
        </div>
      </Section>

      <AdmissionsCta heading={copy.ctaHeading(section.name)} body={copy.ctaBody} cta={copy.cta} />
    </>
  );
}
