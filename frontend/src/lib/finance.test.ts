import { describe, expect, it } from "vitest";
import { ACTIVITY, fee, item, LUNCH, student, TERM_1, TERM_2, TRANSPORT, TUITION } from "@/test/finance";
import { cellKey, classesFrom, defaultTerm, diffFeeGrid, gridItems, initialValues, previousTerm, settleLimited, sortItems } from "./finance";

const TERM_3 = { ...TERM_2, id: 3, label: "Term 3 2027", start_date: "2027-08-30", is_current: false };

describe("terms", () => {
  it("defaults to the asked-for term, else the current one, else the latest", () => {
    expect(defaultTerm([TERM_1, TERM_2, TERM_3], 1)?.id).toBe(1);
    expect(defaultTerm([TERM_1, TERM_2, TERM_3], 99)?.id).toBe(2);
    expect(defaultTerm([TERM_1, TERM_2, TERM_3])?.id).toBe(2);
    expect(defaultTerm([TERM_3, { ...TERM_2, is_current: false }, TERM_1])?.id).toBe(3);
    expect(defaultTerm([])).toBeUndefined();
  });

  it("finds the term just before, by date, whatever order the list is in", () => {
    expect(previousTerm([TERM_3, TERM_1, TERM_2], TERM_3)?.id).toBe(2);
    expect(previousTerm([TERM_3, TERM_1, TERM_2], TERM_2)?.id).toBe(1);
    expect(previousTerm([TERM_3, TERM_1, TERM_2], TERM_1)).toBeUndefined();
  });
});

describe("classesFrom", () => {
  it("lists classes in school order with counts, leaving out students with no class", () => {
    const g4b = { id: 5, name: "Grade 4 Blue", grade: "grade-4" as const };
    const g4a = { id: 6, name: "Grade 4 Amber", grade: "grade-4" as const };
    const pp1 = { id: 7, name: "PP1 Sunflower", grade: "pp1" as const };
    const classes = classesFrom([
      student(1, "A", g4b), student(2, "B", g4b), student(3, "C", pp1), student(4, "D", null), student(5, "E", g4a),
    ]);
    expect(classes.map((c) => [c.name, c.count])).toEqual([["PP1 Sunflower", 1], ["Grade 4 Amber", 1], ["Grade 4 Blue", 2]]);
  });
});

describe("fee table rows", () => {
  it("puts compulsory items first and hides inactive items with no price this term", () => {
    const old = item({ id: 9, name: "Swimming", is_active: false });
    const retired = item({ id: 10, name: "Old levy", is_active: false });
    expect(sortItems([LUNCH, TUITION, TRANSPORT, ACTIVITY]).map((i) => i.name)).toEqual(["Tuition", "Activity", "Lunch", "Transport"]);
    const rows = gridItems([LUNCH, old, TUITION, retired], [fee(old, "grade-1", "500.00")]);
    expect(rows.map((i) => i.name)).toEqual(["Swimming", "Tuition", "Lunch"]);
    expect(rows.find((i) => i.id === retired.id)).toBeUndefined();
  });
});

describe("diffFeeGrid", () => {
  const t4 = fee(TUITION, "grade-4", "18500.00");
  const l4 = fee(LUNCH, "grade-4", "4500.00");
  const items = [TUITION, LUNCH];

  it("creates, updates and deletes by cell, and leaves untouched cells alone", () => {
    const values = initialValues(items, [t4, l4]);
    expect(values[cellKey(TUITION.id, "grade-4")]).toBe("18,500");
    values[cellKey(TUITION.id, "grade-4")] = "19,000"; // update
    values[cellKey(LUNCH.id, "grade-4")] = ""; // clear -> delete
    values[cellKey(TUITION.id, "grade-5")] = "20000"; // new -> create
    const { changes, invalid } = diffFeeGrid(items, [t4, l4], values);
    expect(invalid.size).toBe(0);
    expect(changes).toEqual([
      { op: "update", key: "1:grade-4", item: 1, grade: "grade-4", id: t4.id, amount: "19000.00" },
      { op: "create", key: "1:grade-5", item: 1, grade: "grade-5", amount: "20000.00" },
      { op: "delete", key: "3:grade-4", item: 3, grade: "grade-4", id: l4.id },
    ]);
  });

  it("does not count a reformatted but equal amount as a change", () => {
    const values = initialValues(items, [t4]);
    values[cellKey(TUITION.id, "grade-4")] = "KES 18500.00";
    expect(diffFeeGrid(items, [t4], values).changes).toEqual([]);
  });

  it("reports bad amounts instead of sending them", () => {
    const values = initialValues(items, [t4]);
    values[cellKey(TUITION.id, "grade-4")] = "-5";
    values[cellKey(TUITION.id, "grade-6")] = "1.234";
    const { changes, invalid } = diffFeeGrid(items, [t4], values);
    expect(changes).toEqual([]);
    // "-5" is refused as "must be more than 0" (a sign problem, not a format one).
    expect(Object.fromEntries(invalid)).toEqual({ "1:grade-4": "zero", "1:grade-6": "decimals" });
  });

  it("never touches a locked grade, whatever is typed there", () => {
    const locked = { ...t4, locked: true };
    const values = initialValues(items, [locked]);
    values[cellKey(TUITION.id, "grade-4")] = "";
    values[cellKey(LUNCH.id, "grade-4")] = "4500";
    expect(diffFeeGrid(items, [locked], values).changes).toEqual([]);
  });

  it("never creates a price for an inactive item", () => {
    const off = { ...ACTIVITY, is_active: false };
    const values = initialValues([off], []);
    values[cellKey(off.id, "grade-2")] = "1000";
    expect(diffFeeGrid([off], [], values).changes).toEqual([]);
  });
});

describe("settleLimited", () => {
  it("never runs more than the limit at once, and keeps results in input order", async () => {
    let running = 0;
    let peak = 0;
    const results = await settleLimited([5, 1, 4, 2, 3, 0, 6], 3, async (n) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n));
      running -= 1;
      if (n === 4) throw new Error("refused");
      return n * 10;
    });
    expect(peak).toBe(3);
    expect(results.map((r) => (r.status === "fulfilled" ? r.value : "x"))).toEqual([50, 10, "x", 20, 30, 0, 60]);
    expect((results[2] as PromiseRejectedResult).reason).toEqual(new Error("refused"));
  });

  it("handles no work", async () => {
    expect(await settleLimited([], 6, async () => 1)).toEqual([]);
  });
});
