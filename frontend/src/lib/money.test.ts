import { describe, expect, it } from "vitest";
import { centsToApi, centsToInput, formatCents, formatMoney, formatPlain, parseMoney, sumCents, toCents } from "./money";

describe("toCents", () => {
  it("reads API decimal strings exactly", () => {
    expect(toCents("18500.00")).toBe(1_850_000);
    expect(toCents("0.10")).toBe(10);
    expect(toCents("0.5")).toBe(50);
    expect(toCents("7")).toBe(700);
    expect(toCents("-250.50")).toBe(-25_050);
    expect(toCents("-0.00")).toBe(0);
    // The biggest total the API can send (12 integer digits) is still an exact integer.
    expect(toCents("999999999999.99")).toBe(99_999_999_999_999);
  });

  it("refuses anything that isn't a plain decimal", () => {
    for (const bad of ["", "abc", "1.234", "1e3", "12,500", "NaN", "--1"]) expect(() => toCents(bad)).toThrow();
  });
});

describe("sumCents", () => {
  it("adds without float error", () => {
    // As floats: 0.1 + 0.2 = 0.30000000000000004.
    expect(sumCents(["0.10", "0.20"])).toBe(30);
    expect(formatCents(sumCents(["0.10", "0.20"]))).toBe("KES 0.30");
    // A thousand invoices of 18,500.33 is exactly 18,500,330.00.
    expect(formatCents(sumCents(Array.from({ length: 1000 }, () => "18500.33")))).toBe("KES 18,500,330.00");
    expect(sumCents(["100.00", "-25.50", 1_000])).toBe(8_450);
    expect(sumCents([])).toBe(0);
  });
});

describe("formatting", () => {
  it("shows KES with thousands separators and two decimals", () => {
    expect(formatMoney("18500.00")).toBe("KES 18,500.00");
    expect(formatMoney("1234567.5")).toBe("KES 1,234,567.50");
    expect(formatMoney("999.99")).toBe("KES 999.99");
    expect(formatMoney("0.00")).toBe("KES 0.00");
    expect(formatMoney("-500.00")).toBe("-KES 500.00");
    expect(formatPlain(123_456_789_012)).toBe("1,234,567,890.12");
  });

  it("refuses fractional cents rather than rounding them away", () => {
    expect(() => formatCents(10.5)).toThrow();
  });

  it("writes amounts for the API and for editing", () => {
    expect(centsToApi(1_850_000)).toBe("18500.00");
    expect(centsToApi(5)).toBe("0.05");
    expect(centsToInput(1_850_000)).toBe("18,500");
    expect(centsToInput(1_850_050)).toBe("18,500.50");
  });
});

describe("parseMoney", () => {
  const ok = (input: string) => {
    const r = parseMoney(input);
    if (!r.ok || r.empty) throw new Error(`expected an amount for "${input}"`);
    return r.api;
  };

  it("accepts the ways people type shillings", () => {
    expect(ok("18500")).toBe("18500.00");
    expect(ok("18,500")).toBe("18500.00");
    expect(ok(" 18 500.5 ")).toBe("18500.50");
    expect(ok("KES 18,500.00")).toBe("18500.00");
    expect(ok("Ksh 750")).toBe("750.00");
    expect(ok("450,5")).toBe("450.50"); // phone keypad decimal comma
    expect(ok(".5")).toBe("0.50");
    expect(ok("0007")).toBe("7.00");
    expect(ok("9999999999.99")).toBe("9999999999.99"); // 10 integer digits: the most allowed
  });

  it("treats blank as empty, not as an error", () => {
    expect(parseMoney("")).toEqual({ ok: true, empty: true });
    expect(parseMoney("   ")).toEqual({ ok: true, empty: true });
  });

  it("rejects bad input with a reason", () => {
    const problem = (input: string) => {
      const r = parseMoney(input);
      return r.ok ? null : r.problem;
    };
    // A negative is a sign problem, not a format one: the bursar is told it must be more than 0.
    expect(problem("-500")).toBe("zero");
    expect(problem("−500")).toBe("zero");
    expect(problem(" - 18,500")).toBe("zero");
    expect(problem("-")).toBe("format");
    expect(problem("abc")).toBe("format");
    expect(problem("1,85,00")).toBe("format");
    expect(problem("1e5")).toBe("format");
    expect(problem(".")).toBe("format");
    expect(problem("12.5.0")).toBe("format");
    expect(problem("0")).toBe("zero");
    expect(problem("0.00")).toBe("zero");
    expect(problem("10.555")).toBe("decimals");
    expect(problem("12345678901")).toBe("tooBig");
    expect(problem("99999999999.00")).toBe("tooBig");
  });
});
