import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice } from "@/components/DraftNotice";
import { PageHeader } from "@/components/PageHeader";
import { Reveal } from "@/components/Reveal";
import { Section } from "@/components/Section";
import { SectionHeading } from "@/components/SectionHeading";
import { contact } from "@/content/contact";
import { site } from "@/content/site";
import { pageMetadata } from "@/lib/metadata";
import { arrowLinkClass, cardClass, cardLinkClass, ctaPrimary, eyebrowClass, gridGapClass, headingGapClass } from "@/lib/styles";

export const metadata: Metadata = pageMetadata({ title: contact.title, description: contact.lead, path: "/contact" });

const mapQuery = encodeURIComponent(contact.map.query);
const mapEmbedUrl = `https://www.google.com/maps?q=${mapQuery}&output=embed`;
const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`;

const methods = [
  { label: "Call us", value: site.contact.phone, href: `tel:${site.contact.phone.replace(/\s/g, "")}` },
  { label: "Visit us", value: site.contact.address, href: directionsUrl, external: true },
  // Last, so on tablets it takes a full row: the email address is too long to fit on one line in half a row.
  { label: "Email us", value: site.contact.email, href: `mailto:${site.contact.email}`, wide: true },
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
      <PageHeader title={contact.title} lead={contact.lead} eyebrow="Get in touch" />
      {contact.draft && <DraftNotice />}

      <Section id={contact.details.id} label={contact.details.heading}>
        <ul className={`grid ${gridGapClass} sm:grid-cols-2 xl:grid-cols-3`}>
          {methods.map((m, i) => (
            // min-w-0: a grid item is as wide as its longest word by default, so the email
            // address pushed the card off a 375px screen. Now it wraps.
            <li key={m.label} className={`min-w-0 ${m.wide ? "sm:col-span-2 xl:col-span-1" : ""}`}>
              <Reveal delay={i * 0.08} className="h-full">
                <a
                  href={m.href}
                  {...(m.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className={`${cardLinkClass} relative flex h-full flex-col overflow-hidden`}
                >
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent-400" />
                  <span className={`${eyebrowClass} text-accent-700`}>{m.label}</span>
                  {/* 18px: measured, the email fits one line at 375 and in a third of the row at 1280. */}
                  <span className="mt-2 text-lg font-bold text-primary-900 [overflow-wrap:anywhere] group-hover:underline">
                    <BreakAfterAt text={m.value} />
                  </span>
                </a>
              </Reveal>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy={contact.map.id} tone="muted">
        <div className="grid gap-12 lg:grid-cols-3 lg:gap-10">
          <div>
            <SectionHeading id={contact.hours.id} title={contact.hours.heading} />
            <Reveal delay={0.05}>
              <dl className={`${headingGapClass} ${cardClass} divide-y divide-surface-border`}>
                {contact.hours.items.map((h) => (
                  <div key={h.days} className="py-4 first:pt-0 last:pb-0">
                    <dt className="font-bold text-primary-900">{h.days}</dt>
                    <dd className="mt-0.5 text-ink-muted">{h.time}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-8 text-lg text-ink-muted">{contact.admissionsPrompt.text}</p>
              <Link href="/admissions" className={`${ctaPrimary} mt-4`}>
                {contact.admissionsPrompt.linkLabel}
              </Link>
            </Reveal>
          </div>

          <div className="lg:col-span-2">
            <SectionHeading id={contact.map.id} title={contact.map.heading} />
            <Reveal delay={0.1}>
              <div className={`${headingGapClass} aspect-[4/3] overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-sm sm:aspect-video`}>
                <iframe
                  src={mapEmbedUrl}
                  title={`Map showing ${site.name}`}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full w-full border-0"
                />
              </div>
              <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className={`${arrowLinkClass} mt-5`}>
                {contact.map.directionsLabel} <span aria-hidden="true">↗</span>
              </a>
            </Reveal>
          </div>
        </div>
      </Section>
    </>
  );
}
