import type { ReactNode } from "react";
import { containerClass } from "@/lib/styles";

type PageHeaderProps = {
  title: string;
  lead?: string;
  eyebrow?: string;
  children?: ReactNode;
};

/** Title banner at the top of inner pages: the hero's colours and eyebrow, at page-title scale. */
export function PageHeader({ title, lead, eyebrow, children }: PageHeaderProps) {
  return (
    <header className="relative isolate overflow-hidden bg-gradient-to-br from-primary-950 via-primary-900 to-primary-700 text-ink-inverse">
      {/* A still echo of the hero's soft glow (no motion, nothing to reduce). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-28 -z-10 h-72 w-72 rounded-full bg-primary-400/30 blur-3xl sm:h-96 sm:w-96"
      />
      <div className={`${containerClass} py-14 sm:py-20 lg:py-24`}>
        {eyebrow && (
          <p className="inline-flex items-center gap-3 text-sm font-bold uppercase tracking-widest text-accent-300">
            <span aria-hidden="true" className="h-1.5 w-8 rounded-full bg-accent-400" />
            {eyebrow}
          </p>
        )}
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight text-ink-inverse sm:text-5xl">{title}</h1>
        {lead && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-primary-100 sm:text-xl">{lead}</p>}
        {children}
      </div>
    </header>
  );
}
