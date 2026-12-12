import { describe, expect, it } from "vitest";
import { fillLastRow } from "./grid";

/** Sum of tracks per row, for a grid of `cols` tracks, from the spans fillLastRow gives. */
function rows(n: number, prefix: "sm" | "lg", cols: number, base: number): number[] {
  const out: number[] = [];
  let row = 0;
  for (let i = 0; i < n; i++) {
    const m = fillLastRow(i, n).match(new RegExp(`${prefix}:col-span-(\\d+)`));
    const span = m ? Number(m[1]) : base;
    if (row + span > cols) {
      out.push(row);
      row = 0;
    }
    row += span;
  }
  out.push(row);
  return out;
}

describe("fillLastRow", () => {
  it("fills every row on 6 lg tracks and 2 sm columns, for any number of cards", () => {
    for (let n = 1; n <= 12; n++) {
      expect(rows(n, "lg", 6, 2).every((r) => r === 6)).toBe(true);
      expect(rows(n, "sm", 2, 1).every((r) => r === 2)).toBe(true);
    }
  });

  it("lays five values out as 3 + 2 on large screens and 2 + 2 + 1 on tablets", () => {
    expect([0, 1, 2, 3, 4].map((i) => fillLastRow(i, 5))).toEqual([
      "lg:col-span-2", "lg:col-span-2", "lg:col-span-2", "lg:col-span-3", "sm:col-span-2 lg:col-span-3",
    ]);
  });
});
