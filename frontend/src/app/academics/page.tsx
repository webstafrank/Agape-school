import type { Metadata } from "next";
import Link from "next/link";
import { AcademicsNav } from "@/components/AcademicsNav";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { PagePhoto } from "@/components/PagePhoto";
import { Reveal } from "@/components/Reveal";
import { AdmissionsCta } from "@/components/AdmissionsCta";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { academicSections, academicsOverview } from "@/content/academics";
import { photos } from "@/content/photos";
import { pageMetadata } from "@/lib/metadata";
import { arrowLinkClass, headingGapClass, ruledColumnsClass, ruledItemClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: academicsOverview.title, description: academicsOverview.lead, path: "/academics" });

export default function AcademicsPage() {
  return (
    <>
      <PageHeader title={academicsOverview.title} lead={academicsOverview.lead} photo={photos.graduates} />
      <AcademicsNav />
      {academicsOverview.draft && <DraftNotice />}

      {/* One wide row per section, the photo changing sides; on phones each photo tops its text. */}
      <Section id="sections" labelledBy="sections-list-heading">
        <SectionHeading id="sections-list-heading" title="Our three sections" />
        <ul className={`${headingGapClass} space-y-14 lg:space-y-24`}>
          {academicSections.map((section, i) => (
            <li key={section.slug}>
              <Reveal>
                <Link href={`/academics/${section.slug}`} className="group grid items-center gap-6 rounded-2xl lg:grid-cols-12 lg:gap-14">
                  <span className={`relative -mx-4 block aspect-video overflow-hidden bg-primary-100 sm:mx-0 sm:rounded-2xl lg:col-span-7 ${i % 2 ? "lg:order-last" : ""}`}>
                    <PagePhoto
                      photo={section.photo}
                      sizes="(min-width: 1024px) 57vw, 100vw"
                      className="transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                    />
                  </span>
                  <span className="block lg:col-span-5">
                    <span className="block font-bold text-accent-700">
                      {section.levels}, {section.ages.toLowerCase()}
                    </span>
                    <h3 className="mt-2 text-3xl font-extrabold tracking-tight lg:text-4xl">{section.name}</h3>
                    <span className="mt-3 block text-lg leading-relaxed text-ink-muted">{section.summary}</span>
                    <span className={`${arrowLinkClass} mt-5 text-lg group-hover:underline`}>
                      {academicsOverview.sectionPage.visit(section.name)} <span aria-hidden="true">→</span>
                    </span>
                  </span>
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={academicsOverview.curriculum.id} tone="warm">
        <div className="grid gap-x-16 gap-y-6 lg:grid-cols-2">
          <SectionHeading id={academicsOverview.curriculum.id} title={academicsOverview.curriculum.heading} />
          <p className="text-lg leading-relaxed text-primary-900 lg:text-xl lg:leading-relaxed">{academicsOverview.curriculum.text}</p>
        </div>
      </Section>

      <Section labelledBy={academicsOverview.approach.id}>
        <SectionHeading id={academicsOverview.approach.id} title={academicsOverview.approach.heading} />
        <ul className={`${headingGapClass} ${ruledColumnsClass}`}>
          {academicsOverview.approach.items.map((item) => (
            <li key={item.title} className={ruledItemClass}>
              <h3 className="text-xl font-bold lg:text-2xl">{item.title}</h3>
              <p className="mt-2 text-lg leading-relaxed text-ink-muted">{item.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <AdmissionsCta photo={photos.football} />
    </>
  );
}
