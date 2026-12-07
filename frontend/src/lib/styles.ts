/** Shared Tailwind class strings for portal forms and buttons (tokens only). */
export const fieldClass =
  "mt-1 block w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm focus:border-primary-500 aria-[invalid=true]:border-accent-700";
export const labelClass = "block text-sm font-bold text-primary-900";
/** Caption between a label and its input: what to type, in plain words. */
export const hintClass = "mt-1 text-sm text-ink-muted";
/**
 * A field cell (label, caption, control, error) inside a multi-column grid. It borrows four row
 * tracks from the grid (subgrid), so labels, captions, controls and errors each line up across the
 * row however their text wraps, and an error under one input never pushes its neighbour down.
 * Outside a grid it is just a stacked block.
 */
export const fieldCellClass = "grid grid-rows-subgrid row-span-4 content-start gap-y-0";
export const primaryButton =
  "rounded-full bg-primary-800 px-6 py-2.5 font-bold text-ink-inverse transition-colors hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60";
export const secondaryButton =
  "rounded-full border border-primary-300 px-4 py-1.5 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-60";
export const dangerButton =
  "rounded-full border border-accent-300 px-4 py-1.5 text-sm font-bold text-accent-800 hover:bg-accent-50 disabled:opacity-60";
export const panelClass = "rounded-2xl bg-surface-muted p-6";
