import type { ReactNode } from "react";
import { Reveal } from "./Reveal";

type SectionHeadingProps = {
  /** Id of the h2, for the section's aria-labelledby. */
  id?: string;
  title: ReactNode;
  lead?: ReactNode;
  /** Optional action at the end of the row (a "See all" link). */
  action?: ReactNode;
  className?: string;
};

/**
 * The heading block of a public section: h2, optional lead, optional action. One size and one set
 * of gaps across the site. Put content after it with `headingGapClass`.
 */
export function SectionHeading({ id, title, lead, action, className = "" }: SectionHeadingProps) {
  return (
    <Reveal className={`flex flex-col gap-4 self-start sm:flex-row sm:items-end sm:justify-between ${className}`}>
      <div className="max-w-2xl">
        <h2 id={id} className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl lg:leading-[1.1]">
          {title}
        </h2>
        {lead && <p className="mt-4 text-lg leading-relaxed text-ink-muted">{lead}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </Reveal>
  );
}
