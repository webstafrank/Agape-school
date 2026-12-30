import Link from "next/link";
import { meaning } from "@/content/home";
import { arrowLinkClass } from "@/lib/styles";
import { Reveal } from "./Reveal";
import { Section } from "./Section";

/** What the school's name means, set large on its own: the home page's one text-only moment. */
export function MeaningOfAgape() {
  return (
    <Section labelledBy="meaning-heading" tone="muted">
      <Reveal className="max-w-5xl">
        <h2 id="meaning-heading" className="text-3xl font-bold leading-snug tracking-tight sm:text-5xl sm:leading-[1.2] lg:text-6xl lg:leading-[1.15]">
          {meaning.before} <span className="text-accent-700">{meaning.word}</span>
          {meaning.after}
        </h2>
        <Link href={meaning.link.href} className={`${arrowLinkClass} mt-8 min-h-11 text-lg`}>
          {meaning.link.label} <span aria-hidden="true">→</span>
        </Link>
      </Reveal>
    </Section>
  );
}
