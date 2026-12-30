import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { contact } from "@/content/contact";
import { photos } from "@/content/photos";
import { site } from "@/content/site";
import { mailHref, telHref } from "@/lib/contactLinks";
import { pageMetadata } from "@/lib/metadata";
import { arrowLinkClass, ctaPrimary, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: contact.title, description: contact.lead, path: "/contact" });

const mapQuery = encodeURIComponent(contact.map.query);
const mapEmbedUrl = `https://www.google.com/maps?q=${mapQuery}&output=embed`;
const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`;

const methods = [
  { label: "Call us", value: site.contact.phone, href: telHref },
  { label: "Visit us", value: site.contact.address, href: directionsUrl, external: true },
  { label: "Email us", value: site.contact.email, href: mailHref },
];

/** An email wraps after its "@" (a natural break) before it would break mid-word. */
function BreakAfterAt({ text }: { text: string }) {
  const at = text.indexOf("@");
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at + 1)}
      <wbr />
      {text.slice(at + 1)}
    </>
  );
}

export default function ContactPage() {
  return (
    <>
      <PageHeader title={contact.title} lead={contact.lead} photo={photos.lakeside} />
      {contact.draft && <DraftNotice />}

      <Section id={contact.details.id} label={contact.details.heading}>
        <ul className="border-t border-surface-border">
          {methods.map((m) => (
            <li key={m.label} className="border-b border-surface-border">
              <a
                href={m.href}
                {...(m.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="group flex min-h-20 items-center gap-4 py-5 sm:grid sm:grid-cols-12 sm:items-baseline sm:gap-8 lg:py-8"
              >
                <span className="min-w-0 flex-1 sm:col-span-11 sm:grid sm:grid-cols-11 sm:items-baseline sm:gap-8">
                  <span className="block font-bold text-accent-700 sm:col-span-3 sm:text-lg">{m.label}</span>
                  <span className="mt-1 block font-display text-xl font-bold text-primary-900 [overflow-wrap:anywhere] group-hover:underline sm:col-span-8 sm:mt-0 sm:text-2xl lg:text-4xl">
                    <BreakAfterAt text={m.value} />
                  </span>
                </span>
                <span aria-hidden="true" className="text-2xl text-primary-700 sm:text-right">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={contact.map.id} tone="muted">
        <div className="grid gap-12 lg:grid-cols-3 lg:gap-14">
          <div>
            <SectionHeading id={contact.hours.id} title={contact.hours.heading} />
            <dl className={`${headingGapClass} border-t border-surface-border`}>
              {contact.hours.items.map((h) => (
                <div key={h.days} className="border-b border-surface-border py-4">
                  <dt className="font-bold text-primary-900">{h.days}</dt>
                  <dd className="mt-0.5 text-ink-muted">{h.time}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-8 text-lg text-ink-muted">{contact.admissionsPrompt.text}</p>
            <Link href="/admissions" className={`${ctaPrimary} mt-4 w-full sm:w-auto`}>
              {contact.admissionsPrompt.linkLabel}
            </Link>
          </div>

          <div className="lg:col-span-2">
            <SectionHeading id={contact.map.id} title={contact.map.heading} />
            <div className={`${headingGapClass} aspect-square overflow-hidden rounded-2xl bg-primary-100 sm:aspect-[3/2]`}>
              <iframe
                src={mapEmbedUrl}
                title={`Map showing ${site.name}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-full w-full border-0"
              />
            </div>
            <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className={`${arrowLinkClass} mt-4 min-h-11`}>
              {contact.map.directionsLabel} <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </Section>
    </>
  );
}
