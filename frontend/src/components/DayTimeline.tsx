/**
 * Moments in order along a line: down the left edge on phones, across the page from lg.
 * `numbered` for steps to follow (admissions); plain dots for the shape of a school day.
 * Static (no motion), so there is nothing to reduce.
 */
export function DayTimeline({ moments, numbered = false }: { moments: { title: string; text: string }[]; numbered?: boolean }) {
  return (
    <ol className="lg:flex lg:gap-8">
      {moments.map((moment, i) => (
        <li key={moment.title} className="relative flex gap-5 pb-8 last:pb-0 lg:flex-1 lg:flex-col lg:pb-0">
          {/* The line runs from this marker to the next one; the last moment has none. */}
          {i < moments.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute left-[1.1875rem] top-10 h-[calc(100%-2.5rem)] w-0.5 bg-primary-200 lg:left-10 lg:top-[1.1875rem] lg:h-0.5 lg:w-[calc(100%-0.5rem)]"
            />
          )}
          <span
            aria-hidden="true"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-400 font-display text-lg font-extrabold text-primary-950"
          >
            {numbered ? i + 1 : <span className="h-3 w-3 rounded-full bg-primary-950" />}
          </span>
          <div className="pt-1.5 lg:pt-0">
            <h3 className="text-xl font-bold">{moment.title}</h3>
            <p className="mt-1.5 leading-relaxed text-ink-muted">{moment.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
