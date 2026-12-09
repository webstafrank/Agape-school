import Link from "next/link";
import type { AcademicSection } from "@/content/academics";
import { cardLinkClass, eyebrowClass } from "@/lib/styles";

export function SectionCard({ section }: { section: AcademicSection }) {
  return (
    <Link href={`/academics/${section.slug}`} className={`${cardLinkClass} relative flex h-full flex-col overflow-hidden`}>
      {/* Accent edge that grows on hover; a colour change only for reduced motion. */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 origin-left scale-x-25 bg-accent-400 transition-transform duration-300 group-hover:scale-x-100 motion-reduce:scale-x-100 motion-reduce:transition-none"
      />
      <span className={`${eyebrowClass} text-accent-700`}>{section.levels}</span>
      <h3 className="mt-2 text-2xl font-bold">{section.name}</h3>
      <p className="mt-3 flex-1 leading-relaxed text-ink-muted">{section.summary}</p>
      <span className="mt-6 inline-flex items-center gap-1.5 font-bold text-primary-700">
        Learn more
        <span aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
          →
        </span>
      </span>
    </Link>
  );
}
