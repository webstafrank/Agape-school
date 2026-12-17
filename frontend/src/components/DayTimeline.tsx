/**
 * The shape of a school day as a vertical timeline: a dot per moment on a gold-to-blue line.
 * Static (no motion), so there is nothing to reduce.
 */
export function DayTimeline({ moments }: { moments: { title: string; text: string }[] }) {
  return (
    <ol className="relative">
      {moments.map((moment, i) => (
        <li key={moment.title} className="relative flex gap-5 pb-8 last:pb-0">
          {/* The line runs from this dot to the next one; the last moment has none. */}
          {i < moments.length - 1 && (
            <span aria-hidden="true" className="absolute left-[0.6875rem] top-7 h-[calc(100%-1.75rem)] w-0.5 bg-primary-200" />
          )}
          <span
            aria-hidden="true"
            className="relative mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-4 border-accent-400 bg-surface"
          />
          <div>
            <h3 className="font-display text-lg font-bold text-primary-900">{moment.title}</h3>
            <p className="mt-1 leading-relaxed text-ink-muted">{moment.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
