import { describe, expect, it } from "vitest";
import { amountInWords, toCents } from "./money";
import {
  charWidth,
  columnGap,
  descriptionBudget,
  descriptionHeight,
  descriptionLines,
  descriptionPrintClass,
  descriptionPrintLayout,
  otherFieldsHeight,
  PAGE_WIDTH_PX,
  PRINT_COLUMNS,
  SIZES,
  STEPS,
  textRows,
  type VoucherPrintFields,
} from "./voucherPrint";

/** n numbered item lines, each cut to w characters ("1. Salt 1kg x2 = 100 ..."). */
const items = (n: number, w: number) => Array.from({ length: n }, (_, i) => `${i + 1}. ${"Salt 1kg x2 = 100 ".repeat(30)}`.slice(0, w)).join("\n");
/** n lines that use the server's 500 characters as fully as n lines can. */
const fullLines = (n: number) => items(n, Math.max(1, Math.floor((500 - (n - 1)) / n)));

const SHORT_OPEN: VoucherPrintFields = {
  payee: "Mama Njeri Groceries", category: "Food", method: "Cheque · 000123456789", voided: null,
  receipt: "No photo attached. File the paper receipt with this voucher.", words: amountInWords(toCents("4500.50")),
};
/**
 * PV-2026-00075 on the scratch API, as printed: every other field at its server maximum, voided
 * with a 300-character reason. Chrome measured it at 826px apart from its description body.
 */
const PV75_MEASURED = 826;
const PV75: VoucherPrintFields = {
  payee: `Mama Njeri Groceries and General Supplies Limited, Kitengela Branch (Wholesale and Retail) ${"W".repeat(109)}`,
  category: `R2 critic long category name for print checks ${"x".repeat(34)}`,
  method: `Cheque · ${"1".repeat(60)}`,
  voided: {
    heading: "This voucher is void Voided on 7 December 2026, 11:38 am by Bursara Example.",
    reason: `Reason: ${"Entered twice by mistake and with the wrong payee and amount; the correct voucher was recorded straight after this one. Checked with the head teacher. ".repeat(2).trim().slice(0, 300)}`,
  },
  receipt: `https://res.cloudinary.com/agape/image/upload/v1/receipts/${"r".repeat(437)}.jpg`,
  words: amountInWords(toCents("9999999999.99")),
};
/** Harsher still: the widest characters a bursar can type, in every field, and an inactive category. */
const ALL_MAX_VOIDED: VoucherPrintFields = {
  payee: "W".repeat(200),
  category: `${"M".repeat(80)} (category now inactive)`,
  method: `Cheque · ${"1".repeat(60)}`,
  voided: {
    heading: `This voucher is void Voided on 30 September 2027, 12:59 pm by ${"Bursara Example ".repeat(4).trim()}.`,
    reason: `Reason: ${"W".repeat(300)}`,
  },
  receipt: `https://res.cloudinary.com/agape/image/upload/${"W".repeat(454)}`,
  words: amountInWords(toCents("9999999999.99")),
};

/** Every description shape that matters: realistic lists, the server's worst cases, long tokens. */
const SHAPES: Record<string, string> = {
  short: "Door hinges",
  threeLines: "Repairs to the Grade 4 door\nNew hinges (2)\nLabour",
  "12 lines / 500": Array.from({ length: 12 }, (_, i) => `Item ${i + 1}: assorted school supplies`).join("\n").padEnd(500, ".").slice(0, 500),
  "20 lines": fullLines(20),
  "22 lines": fullLines(22),
  "30 lines": fullLines(30),
  "60 lines": fullLines(60),
  "250 one-char lines": Array(250).fill("W").join("\n"),
  "333 alternating blank": Array.from({ length: 333 }, (_, i) => (i % 2 ? "" : "W")).join("\n"),
  "one 500-char token": "x".repeat(500),
  "100 words": "word ".repeat(100).trim(),
};

describe("textRows", () => {
  it("measures each character (W is widest) and never returns less than one row", () => {
    expect(charWidth("W")).toBeGreaterThan(charWidth("M"));
    expect(charWidth("i")).toBeLessThan(charWidth("a"));
    expect(charWidth("中")).toBe(charWidth("W")); // anything unlisted counts as the widest
    expect(textRows("", 100, 10)).toBe(1);
    expect(textRows("W".repeat(10), 10 * charWidth("W") * 10, 10)).toBe(1);
    expect(textRows("W".repeat(11), 10 * charWidth("W") * 10, 10)).toBe(2);
  });

  it("wraps at spaces like the browser, and breaks a word longer than a row between characters", () => {
    const w = (t: string) => [...t].reduce((a, ch) => a + charWidth(ch), 0) * 10;
    // "aaaa bbbb" in a row that holds "aaaa b": bbbb moves down whole.
    expect(textRows("aaaa bbbb", w("aaaa b"), 10)).toBe(2);
    expect(textRows("aaaa bbbb", w("aaaa bbbb"), 10)).toBe(1);
    // A 30-character token in a 10-character row: three rows.
    expect(textRows("a".repeat(30), w("a".repeat(10)), 10)).toBe(3);
    // anywhere (links): no word wrapping at all.
    expect(textRows("aaaa bbbb", w("aaaa bbbb"), 10, true)).toBe(1);
  });
});

describe("otherFieldsHeight", () => {
  it("is the measured base for a voucher with one row in every field", () => {
    expect(otherFieldsHeight(SHORT_OPEN)).toBe(530);
  });

  it("never underestimates what Chrome measured for the all-maximum voided voucher", () => {
    expect(otherFieldsHeight(PV75)).toBeGreaterThanOrEqual(PV75_MEASURED);
    // ...and not so far over that the description is squeezed for nothing.
    expect(otherFieldsHeight(PV75)).toBeLessThanOrEqual(PV75_MEASURED + 40);
  });

  it("grows with a void notice and with every long field", () => {
    const base = otherFieldsHeight(SHORT_OPEN);
    expect(otherFieldsHeight({ ...SHORT_OPEN, voided: { heading: "This voucher is void", reason: "Reason: Typo" } })).toBeGreaterThan(base);
    expect(otherFieldsHeight({ ...SHORT_OPEN, payee: "W".repeat(200) })).toBeGreaterThan(base);
    expect(otherFieldsHeight({ ...SHORT_OPEN, receipt: "r".repeat(500) })).toBeGreaterThan(base);
  });
});

describe("descriptionPrintLayout", () => {
  const roomy = descriptionBudget(SHORT_OPEN);
  const pv75 = descriptionBudget(PV75);
  const tight = descriptionBudget(ALL_MAX_VOIDED);

  it("keeps short descriptions in one column of normal type", () => {
    expect(descriptionPrintLayout("Door hinges", roomy)).toEqual({ size: "sm", columns: 1 });
    expect(descriptionPrintLayout(SHAPES.threeLines, pv75)).toEqual({ size: "sm", columns: 1 });
  });

  it("grades type, then columns, as lines grow and room shrinks", () => {
    const pick = (shape: string, budget: number) => descriptionPrintLayout(SHAPES[shape], budget);
    // Ordinary other fields: lots of room.
    expect(pick("22 lines", roomy)).toEqual({ size: "sm", columns: 1 });
    expect(pick("30 lines", roomy)).toEqual({ size: "xs", columns: 1 });
    expect(pick("60 lines", roomy)).toEqual({ size: "xs", columns: 2 });
    expect(pick("250 one-char lines", roomy)).toEqual({ size: "xxs", columns: 8 });
    // Every other field at its maximum, voided: less room, so smaller steps and more columns.
    expect(pick("20 lines", pv75)).toEqual({ size: "xs", columns: 2 });
    expect(pick("22 lines", pv75)).toEqual({ size: "xxs", columns: 2 });
    expect(pick("60 lines", pv75)).toEqual({ size: "xxs", columns: 5 });
    expect(pick("250 one-char lines", pv75)).toEqual({ size: "xxs", columns: 24 });
    expect(pick("one 500-char token", pv75)).toEqual({ size: "sm", columns: 1 });
    expect(pick("100 words", pv75)).toEqual({ size: "sm", columns: 1 });
  });

  it("falls back to the most compact layout (fewest columns of equals) when nothing fits", () => {
    expect(descriptionPrintLayout("Door hinges", -50)).toEqual({ size: "xxs", columns: 1 });
    expect(descriptionPrintLayout("x".repeat(500), -50)).toEqual({ size: "xxs", columns: 1 }); // never a token in 48 slivers
    expect(descriptionPrintLayout(SHAPES["250 one-char lines"], -50)).toEqual({ size: "xxs", columns: 48 });
  });

  it("fits every shape inside the room left, even with every other field at its maximum and voided", () => {
    for (const budget of [roomy, pv75]) {
      for (const [name, text] of Object.entries(SHAPES)) {
        expect(text.length, name).toBeLessThanOrEqual(500);
        const layout = descriptionPrintLayout(text, budget);
        expect(descriptionHeight(descriptionLines(text), layout), `${name} @ ${budget}`).toBeLessThanOrEqual(budget);
      }
    }
  });

  /** n lines sharing the server's 500 characters, cut from `fill`; and the blank-line alternation. */
  const sweep = (n: number, fill: string) => [
    Array.from({ length: n }, (_, i) => `${i + 1} ${fill.repeat(500)}`.slice(0, Math.max(1, Math.floor((500 - (n - 1)) / n)))).join("\n"),
    Array.from({ length: Math.min(333, 2 * n - 1) }, (_, i) => (i % 2 ? "" : fill[0])).join("\n"),
  ];
  const fits = (text: string, budget: number) => descriptionHeight(descriptionLines(text), descriptionPrintLayout(text, budget)) <= budget;

  it("fits every line count the server allows (1 to 250, and blank-line alternation) of real text next to max-length fields", () => {
    for (let n = 1; n <= 250; n++) for (const text of sweep(n, "Salt 1kg x2 = 100, ")) expect(fits(text, pv75), `${n} lines`).toBe(true);
  });

  it("fits every line count of the widest character (W) next to ordinary fields", () => {
    for (let n = 1; n <= 250; n++) for (const text of sweep(n, "W")) expect(fits(text, roomy), `${n} lines of W`).toBe(true);
  });

  it("fits one-character lines of the widest character even next to max-length fields", () => {
    expect(fits(SHAPES["250 one-char lines"], pv75)).toBe(true);
    expect(fits(SHAPES["333 alternating blank"], pv75)).toBe(true);
  });

  it("states its limit: with the widest character typed into every field, the fields alone fill the page", () => {
    // 200 W payee, 80 M category, 300 W reason, 454 W receipt path: no description layout can
    // help, so the voucher would run onto a second sheet (text whole, signatures kept together).
    // Real text at the same lengths (PV75) leaves room for every description shape.
    expect(tight).toBeLessThan(0);
    expect(pv75).toBeGreaterThanOrEqual(84); // 250 one-character lines at 48 columns need 84px
  });

  it("never prints below 11px (8.25pt), and never makes a column narrower than one wide glyph", () => {
    expect(Math.min(...Object.values(SIZES).map((s) => s.font))).toBe(11);
    for (const { size, columns } of STEPS) {
      const width = (PAGE_WIDTH_PX - columnGap(columns) * (columns - 1)) / columns;
      if (descriptionHeight(["W"], { size, columns }) !== Infinity) expect(width).toBeGreaterThanOrEqual(SIZES[size].font);
    }
  });

  it("only adds columns as lines are added (monotone)", () => {
    let prev = 0;
    for (let n = 1; n <= 250; n++) {
      const { columns } = descriptionPrintLayout(Array(n).fill("ab").join("\n"), pv75);
      expect(columns).toBeGreaterThanOrEqual(prev);
      prev = columns;
    }
  });
});

describe("descriptionPrintClass", () => {
  it("has literal classes for every step, with the gap columnGap() assumes", () => {
    const gapPx: Record<string, number> = { "gap-x-4": 16, "gap-x-2": 8, "gap-x-1": 4, "gap-x-0.5": 2 };
    for (const step of STEPS) {
      expect(PRINT_COLUMNS[step.columns], `${step.columns} columns`).toBeDefined();
      if (step.columns === 1) continue;
      const cls = descriptionPrintClass(step);
      expect(cls).toContain(`print:columns-${step.columns} `);
      const gap = cls.match(/print:(gap-x-[\d.]+)/)![1];
      expect(gapPx[gap], `${step.columns} columns`).toBe(columnGap(step.columns));
    }
    expect(descriptionPrintClass({ size: "xxs", columns: 3 })).toBe("print:text-[11px] print:leading-[14px] print:columns-3 print:gap-x-4");
  });
});
