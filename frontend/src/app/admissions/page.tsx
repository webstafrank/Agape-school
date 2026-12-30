import type { Metadata } from "next";
import { DayTimeline } from "@/components/DayTimeline";
import { DraftNotice } from "@/components/DraftNotice";
import { EnquiryForm } from "@/components/EnquiryForm";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { admissions } from "@/content/admissions";
import { photos } from "@/content/photos";
import { site } from "@/content/site";
import { telHref } from "@/lib/contactLinks";
import { pageMetadata } from "@/lib/metadata";
import { arrowLinkClass, cardClass, ctaPrimary, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: admissions.title, description: admissions.lead, path: "/admissions" });

export default function AdmissionsPage() {
  return (
    <>
      <PageHeader title={admissions.title} lead={admissions.lead} photo={photos.scouts}>
        {/* The page's one job: get to the form. */}
        <a href={`#${admissions.form.id}`} className={`${ctaPrimary} mt-7 w-full sm:w-auto`}>
          {admissions.form.jumpLabel}
          <span aria-hidden="true">↓</span>
        </a>
      </PageHeader>
      {admissions.draft && <DraftNotice />}

      {/* A real sequence, so it is numbered: across on large screens, down a line on phones. */}
      <Section labelledBy={admissions.steps.id}>
        <SectionHeading id={admissions.steps.id} title={admissions.steps.heading} />
        <div className={headingGapClass}>
          <DayTimeline moments={admissions.steps.items} numbered />
        </div>
      </Section>

      <Section labelledBy={admissions.form.id} tone="muted">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-32">
              <h2 id={admissions.form.id} className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl lg:leading-[1.1]">
                {admissions.form.heading}
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-ink-muted">{admissions.form.preferCall}</p>
              <a href={telHref} className={`${arrowLinkClass} min-h-11 text-xl`}>
                {site.contact.phone}
              </a>
            </div>
          </div>
          <div className={`${cardClass} lg:col-span-8`}>
            <EnquiryForm />
          </div>
        </div>
      </Section>
    </>
  );
}
