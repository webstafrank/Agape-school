import type { Metadata } from "next";
import { DraftNotice } from "@/components/DraftNotice";
import { EnquiryForm } from "@/components/EnquiryForm";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { admissions } from "@/content/admissions";
import { pageMetadata } from "@/lib/metadata";
import { cardClass, ctaAccent, gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: admissions.title, description: admissions.lead, path: "/admissions" });

export default function AdmissionsPage() {
  return (
    <>
      <PageHeader title={admissions.title} lead={admissions.lead} eyebrow="Join our community">
        {/* The page's one job: get to the form. */}
        <a href={`#${admissions.form.id}`} className={`${ctaAccent} mt-8`}>
          {admissions.form.jumpLabel}
          <span aria-hidden="true">↓</span>
        </a>
      </PageHeader>
      {admissions.draft && <DraftNotice />}

      <Section labelledBy={admissions.steps.id}>
        <SectionHeading id={admissions.steps.id} title={admissions.steps.heading} />
        <ol className={`${headingGapClass} grid ${gridGapClass} sm:grid-cols-2 lg:grid-cols-4`}>
          {admissions.steps.items.map((step, i) => (
            <li key={step.title}>
              <Reveal delay={i * 0.08} className="h-full">
                <div className={`${cardClass} h-full`}>
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-400 font-display text-lg font-bold text-primary-950"
                  >
                    {i + 1}
                  </span>
                  <h3 className="mt-5 text-xl font-bold">{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-muted">{step.text}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </Section>

      <Section labelledBy={admissions.form.id} tone="muted" width="narrow">
        <div className={`${cardClass} shadow-lg sm:p-10`}>
          <span aria-hidden="true" className="mb-4 block h-1.5 w-12 rounded-full bg-accent-400" />
          <h2 id={admissions.form.id} className="text-3xl font-bold tracking-tight sm:text-4xl">{admissions.form.heading}</h2>
          <div className="mt-6">
            <EnquiryForm />
          </div>
        </div>
      </Section>
    </>
  );
}
