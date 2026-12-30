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
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview, getAcademicSection } from "@/content/academics";
import { pageMetadata } from "@/lib/metadata";
import { ctaOutline, ctaPrimary, headingGapClass, ruledColumnsClass, ruledItemClass } from "@/lib/styles";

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
      <PageHeader title={section.name} lead={section.summary} eyebrow={`${section.levels}, ${section.ages.toLowerCase()}`} photo={section.photo} video={section.video}>
        <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href={copy.cta.href} className={ctaPrimary}>
            {copy.cta.label}
          </Link>
          <a href="#areas" className={ctaOutline}>
            {copy.jumpLabel}
          </a>
        </div>
      </PageHeader>
      <AcademicsNav current={section.slug} />
      {academicsOverview.draft && <DraftNotice />}

      <Section labelledBy="intro-heading">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-20">
          <SectionHeading id="intro-heading" title={copy.introHeading(section.name)} lead={section.intro} />
          <AcademicsGlance section={section} />
        </div>
        <ul className={`${headingGapClass} ${ruledColumnsClass}`}>
          {section.highlights.map((h) => (
            <li key={h.title} className={ruledItemClass}>
              <h3 className="text-xl font-bold">{h.title}</h3>
              <p className="mt-2 leading-relaxed text-ink-muted">{h.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="areas" labelledBy="areas-heading" tone="warm">
        <div className="grid gap-x-16 gap-y-8 lg:grid-cols-12">
          <SectionHeading id="areas-heading" title="Learning areas" className="lg:col-span-4" />
          <ul className="lg:col-span-8 lg:columns-2 lg:gap-x-12">
            {section.learningAreas.map((area) => (
              <li key={area} className="break-inside-avoid border-b border-accent-300 py-3.5 font-display text-xl font-semibold text-primary-900">
                {area}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section labelledBy="day-heading">
        <SectionHeading id="day-heading" title="A day at school" lead={section.dayAtSchool} />
        <div className={headingGapClass}>
          <DayTimeline moments={section.dayMoments} />
        </div>
        <div className="mt-12 lg:mt-20 lg:grid lg:grid-cols-12 lg:items-baseline lg:gap-8">
          <h3 className="text-2xl font-bold lg:col-span-4">{copy.beyondHeading}</h3>
          <ul className="mt-5 flex flex-wrap gap-2.5 lg:col-span-8 lg:mt-0">
            {section.activities.map((a) => (
              <li key={a} className="rounded-full bg-primary-100 px-5 py-2.5 font-bold text-primary-900">
                {a}
              </li>
            ))}
          </ul>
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
