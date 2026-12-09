import type { ReactNode } from "react";
import { portalHome } from "@/content/portal";

const COLUMNS = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  /** Seven tiles with a two-wide featured one: full rows of 2, then of 4 (admin home). */
  4: "sm:grid-cols-2 xl:grid-cols-4",
} as const;

/** "What you can do": the heading and grid that hold a portal home page's ActionTiles. */
export function ActionGrid({ columns = 3, children }: { columns?: keyof typeof COLUMNS; children: ReactNode }) {
  return (
    <section aria-labelledby="home-actions">
      <h2 id="home-actions" className="text-2xl font-bold">
        {portalHome.actionsTitle}
      </h2>
      <ul className={`mt-4 grid gap-4 ${COLUMNS[columns]}`}>{children}</ul>
    </section>
  );
}
