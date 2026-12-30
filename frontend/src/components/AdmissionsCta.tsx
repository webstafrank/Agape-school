import Link from "next/link";
import { admissionsCta } from "@/content/home";
import type { Photo } from "@/content/photos";
import { containerClass, ctaPrimary, splitGridClass, splitMediaStartClass, splitTextEndClass } from "@/lib/styles";
import { PagePhoto } from "./PagePhoto";

const headingClass =
  "text-3xl font-extrabold leading-tight tracking-tight text-primary-950 sm:text-4xl lg:text-5xl lg:leading-[1.1]";

type AdmissionsCtaProps = {
  heading?: string;
  body?: string;
  cta?: { label: string; href: string };
  photo?: Photo;
};

/**
 * Closing call to action at the foot of a page: a full-width gold band, with a photo bleeding to the
 * left edge (on top on phones) where the page has one to spare. Copy defaults to the home page's; section pages pass their own.
 */
export function AdmissionsCta({
  heading = admissionsCta.heading,
  body = admissionsCta.body,
  cta = admissionsCta.cta,
  photo,
}: AdmissionsCtaProps) {
  if (!photo) {
    return (
      <section aria-labelledby="admissions-cta-heading" className="bg-accent-400">
        <div className={`${containerClass} flex flex-col gap-8 py-12 sm:py-16 lg:flex-row lg:items-center lg:justify-between lg:gap-16 lg:py-20`}>
          <div>
            <h2 id="admissions-cta-heading" className={headingClass}>
              {heading}
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-primary-950">{body}</p>
          </div>
          <Link href={cta.href} className={`${ctaPrimary} w-full shrink-0 sm:w-auto sm:self-start lg:self-auto`}>
            {cta.label}
          </Link>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="admissions-cta-heading" className={`${splitGridClass} bg-accent-400`}>
      <div className={`${splitMediaStartClass} relative overflow-hidden bg-primary-100`}>
        {/* Holds the photo's 16:9 shape; the band can still grow taller than it when the text needs room. */}
        <div className="aspect-video" />
        <PagePhoto photo={photo} sizes="(min-width: 1024px) 50vw, 100vw" />
      </div>
      <div className={`${splitTextEndClass} flex flex-col items-start py-10 sm:py-14 justify-center lg:py-16`}>
        <h2 id="admissions-cta-heading" className={headingClass}>
          {heading}
        </h2>
        <p className="mt-4 max-w-lg text-lg leading-relaxed text-primary-950">{body}</p>
        <Link href={cta.href} className={`${ctaPrimary} mt-8 w-full sm:w-auto`}>
          {cta.label}
        </Link>
      </div>
    </section>
  );
}
