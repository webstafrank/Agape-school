/** One headline figure on a report: label, amount, and a line of context. */
export function ReportStat({
  label,
  value,
  hint,
  tone = "plain",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "plain" | "good" | "attention";
}) {
  const ring = tone === "attention" ? "ring-accent-300 bg-accent-50" : tone === "good" ? "ring-primary-300 bg-primary-50" : "ring-surface-border bg-surface";
  return (
    <div className={`rounded-2xl p-4 ring-1 sm:p-5 print:rounded-none print:p-2 print:ring-0 ${ring}`}>
      <p className="text-sm font-bold text-ink-muted">{label}</p>
      <p className="mt-1 break-words text-2xl font-bold tabular-nums text-primary-900 sm:text-3xl print:text-xl">{value}</p>
      {hint && <p className="mt-1 text-sm text-ink-muted">{hint}</p>}
    </div>
  );
}
