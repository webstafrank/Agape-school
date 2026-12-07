/**
 * How a payment voucher's description is laid out on paper, so the whole voucher prints on ONE
 * A4 page for any description the server accepts, with every other field at its server maximum.
 *
 * The server allows 500 characters and keeps line breaks; runs of blank lines collapse to one
 * (finance/models.py, normalise_multiline_text). So the worst cases are about 250 one-character
 * lines ("a\nb\n...") or about 333 lines alternating a character and a blank line. One step of
 * smaller type cannot hold that: the description gets whatever height the rest of the voucher
 * leaves on the page (estimated from the other fields, which can be long too), and past what one
 * column holds it goes into columns (each line kept whole in its column), with graded type that
 * never drops below 11px (8.25pt). Text is never cut.
 *
 * Pure and deterministic: unit-tested in voucherPrint.test.ts. The constants are Chrome's print
 * layout measured at A4 with 10 mm margins (scripts and PDFs: docs/finance.md, "Bursar expenses
 * screens"); the estimates round up and keep a safety margin.
 */

export type DescriptionSize = "sm" | "xs" | "xxs";
export type DescriptionPrintLayout = { size: DescriptionSize; columns: number };

/** Printable width of A4 with 10 mm margins (190 mm at 96 dpi), in CSS px. */
export const PAGE_WIDTH_PX = 718;
/**
 * Printable height, in CSS px: A4 with 10 mm margins is 1047px, with Chrome's default 0.4in
 * margins 1046px; a little under both.
 */
export const PAGE_HEIGHT_PX = 1040;
/** Kept free below the estimate: wrapping is estimated, not measured. */
export const SAFETY_PX = 8;

/** Font size and line height (px) of each step; 11px is the floor (8.25pt). */
export const SIZES: Record<DescriptionSize, { font: number; line: number }> = {
  sm: { font: 14, line: 20 },
  xs: { font: 12, line: 16 },
  xxs: { font: 11, line: 14 },
};
/** Gap between columns (px): wider gaps for few columns, narrower when there are many. */
export const columnGap = (columns: number) => (columns <= 4 ? 16 : columns <= 16 ? 8 : columns <= 32 ? 4 : 2);

/** Tried in order; the first that fits wins, so short descriptions keep large single-column type. */
export const STEPS: DescriptionPrintLayout[] = [
  { size: "sm", columns: 1 },
  { size: "xs", columns: 1 },
  { size: "xs", columns: 2 },
  { size: "xxs", columns: 2 },
  // One long unbroken line cannot be split across columns: the smallest type in one column.
  { size: "xxs", columns: 1 },
  ...[3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48].map((columns) => ({ size: "xxs" as const, columns })),
];

/**
 * Width of each character as a share of the font size, measured in Chrome in the voucher's print
 * font (the widest of regular, semibold and bold; /tmp/expenses-ui/r3/glyphs2.json), rounded up
 * with a hundredth of headroom. Any character not listed (other scripts, symbols, emoji) is taken
 * as the widest, so a long run of anything the bursar can type is never underestimated.
 */
const CHAR_WIDTHS: [string, number][] = [
  ["\u00b7", 0.25],
  ["!',.:;", 0.26],
  ["ij", 0.27],
  ["/", 0.28],
  [" ", 0.29],
  ["I|", 0.30],
  ["\\l", 0.33],
  ["J", 0.35],
  ["f", 0.36],
  ["()[]t", 0.37],
  ["r{}", 0.41],
  ["-", 0.45],
  ["\"", 0.46],
  ["*", 0.47],
  ["c", 0.48],
  ["?z", 0.49],
  ["s", 0.50],
  ["_`", 0.52],
  ["k", 0.55],
  ["aex", 0.56],
  ["FLvy", 0.58],
  ["ou", 0.59],
  ["hn", 0.60],
  ["E", 0.61],
  ["#$+0123456789<=>Z^bdgpq~", 0.62],
  ["Y", 0.64],
  ["ST", 0.65],
  ["CP", 0.67],
  ["K", 0.68],
  ["X", 0.69],
  ["BR", 0.70],
  ["V", 0.73],
  ["&", 0.74],
  ["GU", 0.75],
  ["AN", 0.76],
  ["D", 0.78],
  ["H", 0.79],
  ["OQ", 0.80],
  ["M", 0.88],
  ["m", 0.89],
  ["w", 0.91],
  ["%", 0.96],
  ["@", 0.97],
  ["W", 1.13],
];
const WIDTH_OF = new Map(CHAR_WIDTHS.flatMap(([chars, w]) => [...chars].map((ch) => [ch, w] as const)));
export const charWidth = (ch: string) => WIDTH_OF.get(ch) ?? WIDEST;

/** The widest character (W), also used for anything unlisted and for the narrowest column allowed. */
const WIDEST = 1.13;

const widthOf = (text: string, font: number) => [...text].reduce((w, ch) => w + charWidth(ch), 0) * font;

/**
 * Rows a text takes when wrapped at `width` px in a `font` px face (at least one), the way the
 * browser does it: words go on the current row while they fit, a word that doesn't starts a new
 * row, and a word longer than a whole row is broken between characters (overflow-wrap). With
 * `anywhere`, text breaks between any characters (break-all: links and references).
 */
export function textRows(text: string, width: number, font: number, anywhere = false): number {
  if (anywhere) return Math.max(1, Math.ceil(widthOf(text, font) / width - 1e-9));
  let rows = 1;
  let x = 0;
  for (const word of text.split(/(?<=\s)/)) {
    const ink = widthOf(word.trimEnd(), font);
    const full = widthOf(word, font);
    if (x + ink <= width) {
      x += full;
      continue;
    }
    if (x > 0) rows += 1;
    if (ink <= width) {
      x = full;
      continue;
    }
    // Longer than a row: broken between characters, the rest starts the next row.
    let rest = 0;
    for (const ch of word.trimEnd()) {
      const w = charWidth(ch) * font;
      if (rest + w > width) {
        rows += 1;
        rest = 0;
      }
      rest += w;
    }
    x = rest + (full - ink);
  }
  return rows;
}

/** The description's lines as printed (blank lines kept: on paper they are a half-line gap). */
export const descriptionLines = (description: string) => description.split("\n");
/** A blank line prints as half a line: enough to show the gap between groups of items. */
export const BLANK_LINE_ROWS = 0.5;

/**
 * Estimated printed height (px) of `lines` at a size and column count. Each line wraps on its
 * own; columns are balanced, and because a line never splits across columns a column can end up
 * one line taller than the average, so the tallest line is added on top. A column too narrow for
 * one wide glyph is never chosen (Infinity).
 */
export function descriptionHeight(lines: string[], { size, columns }: DescriptionPrintLayout): number {
  const { font, line } = SIZES[size];
  const colWidth = (PAGE_WIDTH_PX - columnGap(columns) * (columns - 1)) / columns;
  if (colWidth < font * WIDEST) return Infinity;
  const rows = lines.map((l) => (l === "" ? BLANK_LINE_ROWS : textRows(l, colWidth, font)));
  const total = rows.reduce((a, b) => a + b, 0);
  // A line never splits across columns, so a column can come out up to one line (less a row) taller.
  const tallest = columns > 1 ? Math.max(...rows) - 1 : 0;
  return Math.ceil((Math.ceil(total / columns) + tallest) * line);
}

/** The voucher's other fields, as printed, which decide how much room the description has. */
export type VoucherPrintFields = {
  payee: string;
  /** Category name plus "(category now inactive)" when shown. */
  category: string;
  /** Method label, " · " and the reference when there is one. */
  method: string;
  /** A voided voucher's notice: its first line (title, when and who) and its "Reason: ..." line; null when open. */
  voided: { heading: string; reason: string } | null;
  /** The receipt address printed on paper, or the "no photo" line. */
  receipt: string;
  /** The amount in words. */
  words: string;
};

/**
 * Measured print-layout heights (px). BASE is a voucher with one row in every variable field and
 * no description body: letterhead, field labels, amount panel, headings, signatures, footer and
 * the gaps between them. VOID is the void notice without its text rows (border, padding, note, gap).
 */
export const LAYOUT = {
  base: 530,
  void: 52,
  payeeRow: 24,
  fieldRow: 20,
  reasonRow: 20,
  wordsRow: 24,
  receiptRow: 14,
  /** dl column widths on paper: date 9rem, category and method share the rest (gap 16). */
  sideColumn: (PAGE_WIDTH_PX - 144 - 32) / 2,
};

/** Height (px) the voucher needs on paper apart from the description's body. */
export function otherFieldsHeight(f: VoucherPrintFields): number {
  const payee = textRows(f.payee, PAGE_WIDTH_PX, 16);
  // The reference is monospace (0.6em) and breaks anywhere: counted as digits, which it mostly is.
  const side = Math.max(textRows(f.category, LAYOUT.sideColumn, 14), textRows(f.method, LAYOUT.sideColumn, 14));
  const notice = PAGE_WIDTH_PX - 20; // inside the notice's border and padding
  const voided = f.voided === null ? 0 : LAYOUT.void + (textRows(f.voided.heading, notice, 14) + textRows(f.voided.reason, notice, 14)) * LAYOUT.reasonRow;
  const words = textRows(f.words, PAGE_WIDTH_PX - 24, 16);
  const receipt = textRows(f.receipt, PAGE_WIDTH_PX, 11, true);
  return (
    LAYOUT.base +
    (payee - 1) * LAYOUT.payeeRow +
    (side - 1) * LAYOUT.fieldRow +
    voided +
    (words - 1) * LAYOUT.wordsRow +
    (receipt - 1) * LAYOUT.receiptRow
  );
}

/** Room (px) left for the description's body once everything else is on the page. */
export const descriptionBudget = (f: VoucherPrintFields) => PAGE_HEIGHT_PX - SAFETY_PX - otherFieldsHeight(f);

/**
 * The largest type and fewest columns whose estimated height fits `budget` px. When nothing fits
 * (the other fields alone nearly fill the page), the most compact layout, so as little as
 * possible runs over.
 */
export function descriptionPrintLayout(description: string, budget: number): DescriptionPrintLayout {
  const lines = descriptionLines(description);
  const heights = STEPS.map((step) => descriptionHeight(lines, step));
  const fit = heights.findIndex((h) => h <= budget);
  if (fit >= 0) return STEPS[fit];
  // Least height; of equals, the fewest columns.
  let best = 0;
  heights.forEach((h, i) => {
    if (h < heights[best] || (h === heights[best] && STEPS[i].columns < STEPS[best].columns)) best = i;
  });
  return STEPS[best];
}

/** Literal class names (Tailwind only generates classes it can see whole in the source). */
export const PRINT_SIZE: Record<DescriptionSize, string> = {
  sm: "print:text-sm",
  xs: "print:text-xs",
  xxs: "print:text-[11px] print:leading-[14px]",
};
/** One entry per step; gap classes match columnGap() (16, 8, 4 and 2 px), a test holds them in step. */
export const PRINT_COLUMNS: Record<number, string> = {
  1: "",
  2: "print:columns-2 print:gap-x-4",
  3: "print:columns-3 print:gap-x-4",
  4: "print:columns-4 print:gap-x-4",
  5: "print:columns-5 print:gap-x-2",
  6: "print:columns-6 print:gap-x-2",
  8: "print:columns-8 print:gap-x-2",
  10: "print:columns-10 print:gap-x-2",
  12: "print:columns-12 print:gap-x-2",
  14: "print:columns-14 print:gap-x-2",
  16: "print:columns-16 print:gap-x-2",
  20: "print:columns-20 print:gap-x-1",
  24: "print:columns-24 print:gap-x-1",
  28: "print:columns-28 print:gap-x-1",
  32: "print:columns-32 print:gap-x-1",
  40: "print:columns-40 print:gap-x-0.5",
  48: "print:columns-48 print:gap-x-0.5",
};

/** The print-only classes for a layout (size, columns and gap). */
export const descriptionPrintClass = ({ size, columns }: DescriptionPrintLayout) => `${PRINT_SIZE[size]} ${PRINT_COLUMNS[columns]}`.trim();
