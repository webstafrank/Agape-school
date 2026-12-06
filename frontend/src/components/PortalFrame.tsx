import type { ReactNode } from "react";
import type { NavLink } from "@/content/site";
import { PageHeader } from "./PageHeader";
import { PortalNav } from "./PortalNav";

/** Header + tabs + content area shared by portal sub-pages. */
export function PortalFrame({
  eyebrow,
  nav,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  nav: NavLink[];
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <>
      {/* On paper: no banner (browsers drop its dark background, leaving white text on white)
          and no tabs; a plain title instead. */}
      <div className="print:hidden">
        <PageHeader title={title} lead={lead} eyebrow={eyebrow} />
        <PortalNav links={nav} label={eyebrow} />
      </div>
      <div className="mx-auto w-full max-w-content px-4 py-10 sm:px-6 sm:py-12 print:p-0">
        <p aria-hidden="true" className="mb-4 hidden text-2xl font-bold text-primary-900 print:block">{title}</p>
        {children}
      </div>
    </>
  );
}
