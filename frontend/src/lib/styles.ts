/**
 * Shared Tailwind class strings (tokens only). The layout recipes below are the site's spacing
 * system: every page uses the same container, section rhythm, heading gap and card, so pages
 * line up with each other and with the header and footer.
 */

/** Page width and side gutters. Header, footer, page headers and sections all use it. */
const gutters = "mx-auto w-full px-4 sm:px-6 lg:px-8";
export const containerClass = `${gutters} max-w-content`;
/**
 * From lg, two halves that share the page container's edges while either half can bleed to the
 * screen edge: put text in `splitTextClass` and a photo in `splitMediaClass` (or the `...Start`
 * pair to mirror them). Tracks 1 and 4 are the outer margins (2rem = the lg gutter); 2 and 3 are
 * half the container each. Below lg it is a plain stack.
 */
export const splitGridClass =
  "flex flex-col lg:grid lg:grid-cols-[minmax(2rem,1fr)_minmax(0,38rem)_minmax(0,38rem)_minmax(2rem,1fr)]";
export const splitTextClass = "px-4 sm:px-6 lg:col-start-2 lg:row-start-1 lg:pl-0 lg:pr-14";
export const splitMediaClass = "lg:col-start-3 lg:col-end-5 lg:row-start-1";
export const splitTextEndClass = "px-4 sm:px-6 lg:col-start-3 lg:row-start-1 lg:pl-14 lg:pr-0";
export const splitMediaStartClass = "lg:col-start-1 lg:col-end-3 lg:row-start-1";
/**
 * A list that is a sideways swipe rail on phones (the next card peeks in at the edge) and a
 * three-column grid from md. The rail bleeds through the page gutters. Items use `railItemClass`.
 */
export const railClass =
  "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:py-0 lg:gap-8";
export const railItemClass = "w-[78%] shrink-0 snap-start sm:w-[46%] md:w-auto";
/** Reading width (articles, a single form), same gutters. Never combine with containerClass. */
export const narrowContainerClass = `${gutters} max-w-3xl`;
/** Vertical rhythm of a content section. */
export const sectionYClass = "py-14 sm:py-20 lg:py-28";
/** Gap between a section's heading block and the content under it. */
export const headingGapClass = "mt-8 sm:mt-12";
/** Grid gap for card grids. */
export const gridGapClass = "gap-5 sm:gap-6";

/** The public site's one card surface, on any section background. Padding is separate (media cards bleed). */
const cardSurface = "rounded-2xl border border-surface-border bg-surface shadow-sm";
const cardPadding = "p-6 sm:p-7";
const cardHover =
  "group transition duration-300 ease-out hover:-translate-y-1 hover:border-primary-200 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0";
export const cardClass = `${cardSurface} ${cardPadding}`;
/** A whole-card link whose image runs to the edges: pad the text part with `cardPaddingClass`. */
export const mediaCardLinkClass = `${cardSurface} overflow-hidden ${cardHover}`;
export const cardPaddingClass = cardPadding;
/** Points of equal weight without boxes: columns under a shared rule from md, ruled rows on phones. */
export const ruledColumnsClass = "border-t-4 border-accent-400 md:grid md:grid-cols-3 md:gap-x-10";
export const ruledItemClass = "border-b border-surface-border py-6 last:border-b-0 md:border-b-0 md:pb-0 md:pt-7";

/** Large call-to-action buttons (min 48px tall, for thumbs). */
const ctaBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-base font-bold transition-colors active:translate-y-px";
export const ctaPrimary = `${ctaBase} bg-primary-800 text-ink-inverse hover:bg-primary-700`;
/** Secondary action on a light background (hero, page headers). */
export const ctaOutline = `${ctaBase} border-2 border-primary-800 text-primary-900 hover:bg-primary-50`;
/** Secondary action on a dark background (footer). */
export const ctaOnDark = `${ctaBase} border-2 border-primary-200/60 text-ink-inverse hover:border-ink-inverse hover:bg-ink-inverse/10`;
/** Text link with an arrow ("Learn more →"). */
export const arrowLinkClass = "inline-flex items-center gap-1.5 font-bold text-primary-700 hover:underline";

/* Portal forms and buttons. */
export const fieldClass =
  // min-w-0: a grid item's min width defaults to its content, and Chrome's date input is wider
  // than a 375px two-column cell, so without it the field spills past its card.
  "mt-1 block w-full min-w-0 rounded-lg border border-surface-field bg-surface px-3 py-2.5 text-ink shadow-sm focus:border-primary-500 aria-[invalid=true]:border-accent-700";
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
