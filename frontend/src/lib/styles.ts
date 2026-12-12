/**
 * Shared Tailwind class strings (tokens only). The layout recipes below are the site's spacing
 * system: every page uses the same container, section rhythm, heading gap and card, so pages
 * line up with each other and with the header and footer.
 */

/** Page width and side gutters. Header, footer, page headers and sections all use it. */
const gutters = "mx-auto w-full px-4 sm:px-6 lg:px-8";
export const containerClass = `${gutters} max-w-content`;
/** Full screen width, same gutters: the header bar, so the name sits at the left edge and the links at the right. */
export const edgeContainerClass = gutters;
/** Reading width (articles, a single form), same gutters. Never combine with containerClass. */
export const narrowContainerClass = `${gutters} max-w-3xl`;
/** Vertical rhythm of a content section. */
export const sectionYClass = "py-16 sm:py-20 lg:py-24";
/** Gap between a section's heading block and the content under it. */
export const headingGapClass = "mt-10 sm:mt-12";
/** Grid gap for card grids. */
export const gridGapClass = "gap-5 sm:gap-6";

/** The public site's one card surface, on any section background. Padding is separate (media cards bleed). */
const cardSurface = "rounded-2xl border border-surface-border bg-surface shadow-sm";
const cardPadding = "p-6 sm:p-7";
const cardHover =
  "group transition duration-300 ease-out hover:-translate-y-1 hover:border-primary-200 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0";
export const cardClass = `${cardSurface} ${cardPadding}`;
/** A whole-card link: lifts on hover (no movement for reduced motion). Add the display (flex / block). */
export const cardLinkClass = `${cardSurface} ${cardPadding} ${cardHover}`;
/** A whole-card link whose image runs to the edges: pad the text part with `cardPaddingClass`. */
export const mediaCardLinkClass = `${cardSurface} overflow-hidden ${cardHover}`;
export const cardPaddingClass = cardPadding;
/** Numbered step marker (admissions steps, how we teach): one design wherever steps are numbered. */
export const stepBadgeClass =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-400 font-display text-lg font-bold text-primary-950";
/** Small uppercase label above a heading or value. Add the colour: text-accent-700 on light, text-accent-300 on dark. */
export const eyebrowClass = "text-sm font-bold uppercase tracking-widest";

/** Large call-to-action buttons (min 48px tall, for thumbs). */
const ctaBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-base font-bold transition-colors";
export const ctaPrimary = `${ctaBase} bg-primary-800 text-ink-inverse hover:bg-primary-700`;
export const ctaAccent = `${ctaBase} bg-accent-400 text-primary-950 shadow-lg hover:bg-accent-300`;
/** Secondary action on a dark background (hero, page headers). */
export const ctaOnDark = `${ctaBase} border-2 border-primary-200/60 text-ink-inverse hover:border-ink-inverse hover:bg-ink-inverse/10`;
/** Text link with an arrow ("Learn more →"). */
export const arrowLinkClass = "inline-flex items-center gap-1.5 font-bold text-primary-700 hover:underline";

/* Portal forms and buttons. */
export const fieldClass =
  // min-w-0: a grid item's min width defaults to its content, and Chrome's date input is wider
  // than a 375px two-column cell, so without it the field spills past its card.
  "mt-1 block w-full min-w-0 rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm focus:border-primary-500 aria-[invalid=true]:border-accent-700";
export const labelClass = "block text-sm font-bold text-primary-900";
/** Caption between a label and its input: what to type, in plain words. */
export const hintClass = "mt-1 text-sm text-ink-muted";
/**
 * A field cell (label, caption, control, error) inside a multi-column grid. It borrows four row
 * tracks from the grid (subgrid), so labels, captions, controls and errors each line up across the
 * row however their text wraps, and an error under one input never pushes its neighbour down.
 * Use it only inside a grid: on its own, Chrome sized a textarea in it to one line (22px, ignoring
 * rows), which squashed the admissions Message box. A full-width field spans the grid instead.
 */
export const fieldCellClass = "grid grid-rows-subgrid row-span-4 content-start gap-y-0";
export const primaryButton =
  "rounded-full bg-primary-800 px-6 py-2.5 font-bold text-ink-inverse transition-colors hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60";
export const secondaryButton =
  "rounded-full border border-primary-300 px-4 py-1.5 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-60";
export const dangerButton =
  "rounded-full border border-accent-300 px-4 py-1.5 text-sm font-bold text-accent-800 hover:bg-accent-50 disabled:opacity-60";
export const panelClass = "rounded-2xl bg-surface-muted p-6";
