import Link from "next/link";
import type { AcademicSection } from "@/content/academics";
import { PagePhoto } from "./PagePhoto";

/** One school section as a photo with its name and summary under it; the whole card is the link. */
export function SectionCard({ section }: { section: AcademicSection }) {
  return (
    <Link href={`/academics/${section.slug}`} className="group flex h-full flex-col rounded-2xl">
      <span className="relative block aspect-video overflow-hidden rounded-2xl bg-primary-100">
        <PagePhoto
          photo={section.photo}
          sizes="(min-width: 1280px) 384px, (min-width: 768px) 31vw, 78vw"
          className="transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      </span>
      <h3 className="mt-5 text-2xl font-bold group-hover:underline group-hover:decoration-accent-400 group-hover:decoration-4 group-hover:underline-offset-4">
        {section.name}
      </h3>
      <span className="mt-1 font-bold text-accent-700">{section.levels}</span>
      <span className="mt-2 leading-relaxed text-ink-muted">{section.summary}</span>
    </Link>
  );
}
