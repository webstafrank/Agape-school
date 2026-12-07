import { formatMoney, toCents } from "@/lib/money";
import { barPercent } from "@/lib/reports";

export type ShareLine = { key: string; label: string; total: string; count: number };

/** Lines with a token-coloured bar each, sized against the largest. Zero lines are left out. */
export function ShareBars({ lines, tone, countLabel }: { lines: ShareLine[]; tone: "in" | "out"; countLabel: (n: number) => string }) {
  const shown = lines.filter((l) => toCents(l.total) > 0);
  const largest = Math.max(0, ...shown.map((l) => toCents(l.total)));
  return (
    <ul className="space-y-3">
      {shown.map((l) => (
        <li key={l.key}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold text-ink">{l.label}</span>
            <span className="tabular-nums text-ink">
              <strong>{formatMoney(l.total)}</strong> <span className="text-sm text-ink-muted">({countLabel(l.count)})</span>
            </span>
          </div>
          <div aria-hidden="true" className="mt-1 h-2.5 rounded-full bg-surface-border print:hidden">
            <div
              className={`h-2.5 rounded-full ${tone === "in" ? "bg-primary-600" : "bg-accent-500"}`}
              style={{ width: `${barPercent(l.total, largest)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
