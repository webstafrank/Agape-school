import { describe, expect, it } from "vitest";
import { balanceRow } from "@/test/finance";
import type { BalanceRow } from "./api";
import {
  balanceTotals,
  balancesParams,
  balancesSearch,
  barPercent,
  cashbookParams,
  cashbookSearch,
  classOptions,
  dayOfMonthValue,
  filterBalances,
  matchesStudent,
  monthValue,
  readBalances,
  readCashbook,
  sortBalances,
  yearChoices,
} from "./reports";

const q = (s: string) => new URLSearchParams(s);

describe("cashbook URL state", () => {
  it("defaults to this month and leaves defaults out of the URL", () => {
    const v = readCashbook(q(""));
    expect(v).toEqual({ period: "month", date: null, term: null });
    expect(cashbookSearch(v)).toBe("");
    expect(cashbookParams(v)).toEqual({ period: "month" });
  });

  it("round-trips every period", () => {
    for (const s of ["period=day&date=2027-02-14", "period=week&date=2027-02-14", "date=2027-02-01", "period=year&date=2027-01-01", "period=term&term=3"]) {
      expect(cashbookSearch(readCashbook(q(s)))).toBe(`?${s}`);
    }
    expect(cashbookParams(readCashbook(q("period=term&term=3")))).toEqual({ period: "term", term: 3 });
    expect(cashbookParams(readCashbook(q("period=day&date=2027-02-14")))).toEqual({ period: "day", date: "2027-02-14" });
  });

  it("drops junk: unknown periods, impossible or out-of-range dates, bad term ids, params of the other kind", () => {
    expect(readCashbook(q("period=fortnight&date=2027-02-30"))).toEqual({ period: "month", date: null, term: null });
    expect(readCashbook(q("period=day&date=1999-12-31")).date).toBeNull();
    expect(readCashbook(q("period=day&date=2101-01-01")).date).toBeNull();
    expect(readCashbook(q("period=term&term=0")).term).toBeNull();
    expect(readCashbook(q("period=term&term=1e3")).term).toBeNull();
    expect(readCashbook(q("period=term&date=2027-02-01")).date).toBeNull();
    expect(readCashbook(q("period=week&term=3")).term).toBeNull();
  });

  it("converts month inputs", () => {
    expect(monthValue("2027-02-14")).toBe("2027-02");
    expect(dayOfMonthValue("2027-02")).toBe("2027-02-01");
    expect(dayOfMonthValue("2027-13")).toBeNull();
    expect(dayOfMonthValue("")).toBeNull();
  });

  it("offers years from the earliest term (or five back) to next year, newest first", () => {
    expect(yearChoices(2027, [])).toEqual([2028, 2027, 2026, 2025, 2024, 2023, 2022]);
    expect(yearChoices(2027, [2019, 2027])).toHaveLength(10); // 2028 down to 2019
    expect(yearChoices(2027, [2019]).at(-1)).toBe(2019);
    expect(yearChoices(2001, []).at(-1)).toBe(2000); // never below the server's limit
  });

  it("sizes bars against the largest line, never zero-width for money that exists", () => {
    expect(barPercent("500.00", 100000)).toBe(50);
    expect(barPercent("0.01", 100000)).toBe(2);
    expect(barPercent("0.00", 100000)).toBe(0);
    expect(barPercent("10.00", 0)).toBe(0);
  });
});

describe("balances", () => {
  const amy = balanceRow({ id: 1, name: "Amy Kamau", billed: "20000.00", paid: "5249.50", term_outstanding: "14750.50", outstanding: "14750.50", balance: "14750.50" });
  const ben = balanceRow({
    id: 2, name: "Ben Otieno", billed: "20000.00", term_outstanding: "20000.00", arrears: "19750.50", outstanding: "39750.50", balance: "39750.50",
    school_class: { id: 2, name: "Grade 4 Red", grade: "grade-4", grade_label: "Grade 4", year: 2027 },
  });
  const cal = balanceRow({
    id: 3, name: "Cal Mwangi", credit: "6000.00", balance: "-6000.00",
    school_class: { id: 3, name: "Grade 7 Gold", grade: "grade-7", grade_label: "Grade 7", year: 2027 },
  });
  const fay = balanceRow({ id: 4, name: "Fay Njeri", school_class: { id: 4, name: "PP1 Sun", grade: "pp1", grade_label: "PP1", year: 2027 } });
  const gus = balanceRow({ id: 5, name: "gus Ali", school_class: null, arrears: "0.10", outstanding: "0.10", balance: "0.10" });
  const rows = [amy, ben, cal, fay, gus];
  const names = (rs: BalanceRow[]) => rs.map((r) => r.student.name);
  const view = readBalances(q(""));

  it("reads and writes the URL, dropping junk", () => {
    expect(view).toEqual({ term: null, grade: null, cls: null, status: null, q: "", sort: "balance" });
    const s = "term=2&grade=grade-4&class=7&status=arrears&q=ben&sort=name";
    expect(balancesSearch(readBalances(q(s)))).toBe(`?${s}`);
    expect(readBalances(q("term=x&grade=grade-99&class=-1&status=late&sort=constructor"))).toEqual(view);
    expect(readBalances(q(`q=${"x".repeat(150)}`)).q).toHaveLength(100);
    // Control characters the server refuses are dropped, so Download CSV can't fail on them.
    expect(readBalances(q("q=a%1Bb%00c%7Fd")).q).toBe("abcd");
    expect(readBalances(q("q=a%09b")).q).toBe("a\tb");
  });

  it("sends the screen's filters to the CSV download", () => {
    expect(balancesParams({ ...view, grade: "grade-4", cls: 2, status: "owing", q: "  ben " }, 9)).toEqual({
      term: 9, grade: "grade-4", school_class: 2, status: "owing", q: "ben", sort: "balance",
    });
    expect(balancesParams(view, 9)).toEqual({ term: 9, grade: undefined, school_class: undefined, status: undefined, q: undefined, sort: "balance" });
  });

  it("filters by grade, class, status and every search word (name or admission no.)", () => {
    expect(names(filterBalances(rows, { ...view, grade: "grade-4" }))).toEqual(["Amy Kamau", "Ben Otieno"]);
    expect(names(filterBalances(rows, { ...view, cls: 2 }))).toEqual(["Ben Otieno"]);
    expect(names(filterBalances(rows, { ...view, status: "owing" }))).toEqual(["Amy Kamau", "Ben Otieno", "gus Ali"]);
    expect(names(filterBalances(rows, { ...view, status: "arrears" }))).toEqual(["Ben Otieno", "gus Ali"]);
    expect(names(filterBalances(rows, { ...view, status: "credit" }))).toEqual(["Cal Mwangi"]);
    expect(names(filterBalances(rows, { ...view, status: "clear" }))).toEqual(["Cal Mwangi", "Fay Njeri"]);
    expect(matchesStudent(ben, "otieno BEN")).toBe(true);
    expect(matchesStudent(ben, "adm-2")).toBe(true);
    expect(matchesStudent(ben, "ben kamau")).toBe(false);
    expect(matchesStudent(ben, "   ")).toBe(true);
    // Same word split as the server's SEARCH_BLANKS (finance/reports.py).
    expect(matchesStudent(ben, "otieno\ufeffben")).toBe(true);
    expect(matchesStudent(ben, "otieno\u0085ben")).toBe(true);
  });

  it("sorts like the server: balance, arrears, name, school order of classes with no class last", () => {
    expect(names(sortBalances(rows, "balance"))).toEqual(["Ben Otieno", "Amy Kamau", "gus Ali", "Fay Njeri", "Cal Mwangi"]);
    expect(names(sortBalances(rows, "arrears"))).toEqual(["Ben Otieno", "gus Ali", "Amy Kamau", "Fay Njeri", "Cal Mwangi"]);
    expect(names(sortBalances(rows, "name"))).toEqual(["Amy Kamau", "Ben Otieno", "Cal Mwangi", "Fay Njeri", "gus Ali"]);
    expect(names(sortBalances(rows, "class"))).toEqual(["Fay Njeri", "Amy Kamau", "Ben Otieno", "Cal Mwangi", "gus Ali"]);
    expect(names(rows)).toEqual(["Amy Kamau", "Ben Otieno", "Cal Mwangi", "Fay Njeri", "gus Ali"]); // not mutated
  });

  it("breaks name ties in code-point order like the server's Python sort, not locale order", () => {
    // localeCompare ignores punctuation ("O'Brien" ~ "OBrien"); Python compares code points ("'" < "b").
    const a = balanceRow({ id: 7, name: "Obama" });
    const b = balanceRow({ id: 8, name: "O'Neil" });
    const c = balanceRow({ id: 9, name: "O-Neil" });
    expect(names(sortBalances([a, b, c], "name"))).toEqual(["O'Neil", "O-Neil", "Obama"]);
    expect(["obama", "o'neil", "o-neil"].sort()).toEqual(["o'neil", "o-neil", "obama"]); // what Python's sorted() gives too
  });

  it("adds up the rows shown exactly, in cents", () => {
    const t = balanceTotals(rows);
    expect(t).toMatchObject({ students: 5, owing: 3, withArrears: 2, inCredit: 1 });
    expect(t.billed).toBe(4000000);
    expect(t.arrears).toBe(1975060); // 19750.50 + 0.10
    expect(t.outstanding).toBe(5450110); // 14750.50 + 39750.50 + 0.10
    expect(t.balance).toBe(4850110); // outstanding - 6000.00 credit
    expect(balanceTotals([]).balance).toBe(0);
  });

  it("lists the classes present, in school order, narrowed to a grade", () => {
    expect(classOptions(rows, null).map((c) => c.name)).toEqual(["PP1 Sun", "Grade 4 Blue", "Grade 4 Red", "Grade 7 Gold"]);
    expect(classOptions(rows, "grade-4").map((c) => c.id)).toEqual([1, 2]);
  });
});
