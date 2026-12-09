import type { ReactNode } from "react";
import { eyebrowClass } from "@/lib/styles";
import { Reveal } from "./Reveal";

type SectionHeadingProps = {
  /** Id of the h2, for the section's aria-labelledby. */
  id?: string;
  title: ReactNode;
  eyebrow?: string;
  lead?: ReactNode;
  align?: "start" | "center";
  /** `dark` on a dark band (light text). */
  tone?: "light" | "dark";
  /** Optional action at the end of the row (a "See all" link). */
  action?: ReactNode;
  className?: string;
};

/**
 * The heading block every public section opens with: accent rule, optional eyebrow, h2, optional
 * lead. One size and one set of gaps across the site. Put content after it with `headingGapClass`.
 */
export function SectionHeading({
  id,
  title,
  eyebrow,
  lead,
  align = "start",
  tone = "light",
  action,
  className = "",
}: SectionHeadingProps) {
  const center = align === "center";
  const dark = tone === "dark";
  return (
    <Reveal
      className={`flex flex-col gap-4 ${center ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between"} ${className}`}
    >
      <div className={`max-w-2xl ${center ? "mx-auto" : ""}`}>
        <span aria-hidden="true" className={`mb-4 block h-1.5 w-12 rounded-full bg-accent-400 ${center ? "mx-auto" : ""}`} />
        {eyebrow && <p className={`mb-2 ${eyebrowClass} ${dark ? "text-accent-300" : "text-accent-700"}`}>{eyebrow}</p>}
        <h2
          id={id}
          className={`text-3xl font-bold tracking-tight sm:text-4xl ${dark ? "text-ink-inverse" : ""}`}
        >
          {title}
        </h2>
        {lead && <p className={`mt-4 text-lg leading-relaxed ${dark ? "text-primary-100" : "text-ink-muted"}`}>{lead}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </Reveal>
  );
}
