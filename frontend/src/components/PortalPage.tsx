import type { ReactNode } from "react";

/**
 * Title + lead + content for a student or staff portal page (the sidebar comes from the portal layout).
 * `printHeader={false}` leaves the page title off paper, for pages that print their own heading (receipts).
 */
export function PortalPage({
  title,
  lead,
  children,
  printHeader = true,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
  printHeader?: boolean;
}) {
  return (
    <>
      <header className={`mb-8 border-b border-surface-border pb-6 ${printHeader ? "" : "print:hidden"}`}>
        <span aria-hidden="true" className="mb-4 block h-1.5 w-12 rounded-full bg-accent-400" />
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        {lead && <p className="mt-3 max-w-2xl text-lg text-ink-muted">{lead}</p>}
      </header>
      {children}
    </>
  );
}
