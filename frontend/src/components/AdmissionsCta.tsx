import Link from "next/link";
import type { ReactNode } from "react";
import { admissionsCta } from "@/content/home";
import { containerClass, ctaAccent } from "@/lib/styles";
import { Reveal } from "./Reveal";

type AdmissionsCtaProps = {
  heading?: string;
  body?: string;
  cta?: { label: string; href: string };
  /** Extra action beside the main one. */
  secondary?: ReactNode;
  /** After a plain section: drop the top padding so the two don't stack into a double gap. */
  joinPrevious?: boolean;
};

/**
 * Closing call to action at the foot of a page: a dark rounded panel inside the page container,
 * the page's last and strongest step. Copy defaults to the home page's; section pages pass their own.
 */
export function AdmissionsCta({
  heading = admissionsCta.heading,
  body = admissionsCta.body,
  cta = admissionsCta.cta,
  secondary,
  joinPrevious = false,
}: AdmissionsCtaProps) {
  return (
    <section
      aria-labelledby="admissions-cta-heading"
      className={`bg-surface pb-16 sm:pb-20 lg:pb-24 ${joinPrevious ? "" : "pt-16 sm:pt-20 lg:pt-24"}`}
    >
      <div className={containerClass}>
        <Reveal className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 px-6 py-12 text-ink-inverse shadow-xl sm:px-10 sm:py-14 lg:px-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-24 -z-10 h-64 w-64 rounded-full bg-primary-400/30 blur-3xl"
          />
          <div className="flex flex-col items-start gap-8 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <span aria-hidden="true" className="mb-4 block h-1.5 w-12 rounded-full bg-accent-400" />
              <h2 id="admissions-cta-heading" className="text-3xl font-bold tracking-tight text-ink-inverse sm:text-4xl">
                {heading}
              </h2>
              <p className="mt-4 text-lg leading-relaxed text-primary-100">{body}</p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 sm:flex-row md:w-auto">
              <Link href={cta.href} className={`${ctaAccent} whitespace-nowrap`}>
                {cta.label}
              </Link>
              {secondary}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
