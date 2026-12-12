import type { ReactNode } from "react";
import { containerClass, narrowContainerClass, sectionYClass } from "@/lib/styles";

export type SectionTone = "plain" | "muted" | "dark" | "warm";

const TONES: Record<SectionTone, string> = {
  plain: "bg-surface",
  muted: "bg-surface-muted",
  dark: "bg-primary-900 text-ink-inverse",
  warm: "bg-accent-100",
};

const WIDTHS = {
  content: containerClass,
  narrow: narrowContainerClass,
} as const;

type SectionProps = {
  children: ReactNode;
  /** Background band. Alternate plain and muted down a page. */
  tone?: SectionTone;
  /** `narrow` for reading-width content (articles, single forms). */
  width?: keyof typeof WIDTHS;
  id?: string;
  labelledBy?: string;
  label?: string;
  className?: string;
};

/**
 * One band of a public page: background, the site's vertical rhythm, and the page container.
 * Every content section on the public site goes through this, so spacing is the same everywhere.
 */
export function Section({ children, tone = "plain", width = "content", id, labelledBy, label, className = "" }: SectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      data-tone={tone}
      className={`${TONES[tone]} ${sectionYClass} ${className}`}
    >
      <div className={WIDTHS[width]}>{children}</div>
    </section>
  );
}
