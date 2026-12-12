import type { ReactNode } from "react";
import { portalHome } from "@/content/portal";

const COLUMNS = {
  2: "sm:grid-cols-2",
  /** Three across only from xl: beside the sidebar at lg a third of the row was ~210px and tile titles broke. */
  3: "sm:grid-cols-2 xl:grid-cols-3",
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
