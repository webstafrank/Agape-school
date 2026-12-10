import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AcademicsNav } from "@/components/AcademicsNav";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview, getAcademicSection } from "@/content/academics";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, gridGapClass, headingGapClass } from "@/lib/styles";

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

  return (
    <>
      <PageHeader title={section.name} lead={section.summary} eyebrow={`${section.levels} · ${section.ages}`} />
      <AcademicsNav current={section.slug} />
      {academicsOverview.draft && <DraftNotice />}

      <Section label="Introduction">
        <Reveal className="max-w-3xl">
          <span aria-hidden="true" className="mb-6 block h-1.5 w-12 rounded-full bg-accent-400" />
          <p className="font-display text-xl leading-relaxed text-primary-900 sm:text-2xl sm:leading-relaxed">{section.intro}</p>
        </Reveal>
        <ul className={`${headingGapClass} grid ${gridGapClass} md:grid-cols-3`}>
          {section.highlights.map((h, i) => (
            <li key={h.title}>
              <Reveal delay={i * 0.08} className="h-full">
                <div className={`${cardClass} relative h-full overflow-hidden`}>
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent-400" />
                  <h2 className="text-xl font-bold">{h.title}</h2>
                  <p className="mt-2 leading-relaxed text-ink-muted">{h.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy="areas-heading" tone="muted">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHeading id="areas-heading" title="Learning areas" />
            <Reveal delay={0.05}>
              <ul className={`${headingGapClass} grid gap-3 sm:grid-cols-2`}>
                {section.learningAreas.map((area) => (
                  <li key={area} className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface px-4 py-3 shadow-sm">
                    <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent-400" />
                    <span className="font-semibold text-primary-900">{area}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
          <div>
            <SectionHeading id="day-heading" title="A day at school" />
            <Reveal delay={0.05}>
              <p className={`${headingGapClass} text-lg leading-relaxed text-ink-muted`}>{section.dayAtSchool}</p>
            </Reveal>
            <h3 className="mt-10 text-xl font-bold">Beyond the classroom</h3>
            <ul className="mt-4 flex flex-wrap gap-2">
              {section.activities.map((a) => (
                <li key={a} className="rounded-full border border-primary-200 bg-surface px-4 py-2 text-sm font-semibold text-primary-800">
                  {a}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <AdmissionsCta
        heading={`Interested in ${section.name}?`}
        body="Book a visit or start an application today."
        cta={{ label: "Admissions", href: "/admissions" }}
      />
    </>
  );
}
