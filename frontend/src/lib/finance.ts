/**
 * Pure helpers behind the bursar's fee screens: grade order, term choice, class
 * lists, and turning an edited fee table into the exact API calls to make.
 * No React and no network here, so every rule is unit-tested in finance.test.ts.
 */
import type { FeeItem, FeeStructure, FinanceStudent, Grade, Term } from "@/lib/api";
import { centsToInput, parseMoney, toCents, type MoneyProblem } from "@/lib/money";

/** School order, youngest first. Matches the backend's Grade choices. */
export const GRADES: Grade[] = [
  "pp1", "pp2", "grade-1", "grade-2", "grade-3", "grade-4", "grade-5", "grade-6", "grade-7", "grade-8", "grade-9",
];

const GRADE_INDEX = new Map(GRADES.map((g, i) => [g, i]));

/** Terms in calendar order, oldest first. */
export function sortTerms(terms: Term[]): Term[] {
  return [...terms].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id);
}

/** The term a picker should start on: the one asked for, else the current term, else the latest. */
export function defaultTerm(terms: Term[], wanted?: number | null): Term | undefined {
  return (
    (wanted != null ? terms.find((t) => t.id === wanted) : undefined) ??
    terms.find((t) => t.is_current) ??
    sortTerms(terms).at(-1)
  );
}

/** The term just before `term` in the calendar, or undefined when it is the first. */
export function previousTerm(terms: Term[], term: Term): Term | undefined {
  const sorted = sortTerms(terms);
  const i = sorted.findIndex((t) => t.id === term.id);
  return i > 0 ? sorted[i - 1] : undefined;
}

export type ClassOption = { id: number; name: string; grade: Grade; count: number };

/** The classes students are in, in school order (grade, then name), with how many students each. */
export function classesFrom(students: FinanceStudent[]): ClassOption[] {
  const byId = new Map<number, ClassOption>();
  for (const s of students) {
    const c = s.school_class;
    if (!c) continue;
    const found = byId.get(c.id);
    if (found) found.count += 1;
    else byId.set(c.id, { id: c.id, name: c.name, grade: c.grade, count: 1 });
  }
  return [...byId.values()].sort(
    (a, b) => (GRADE_INDEX.get(a.grade) ?? 99) - (GRADE_INDEX.get(b.grade) ?? 99) || a.name.localeCompare(b.name),
  );
}

/** Compulsory items first, then optional; each by sort order, then name. */
export function sortItems(items: FeeItem[]): FeeItem[] {
  return [...items].sort(
    (a, b) => Number(a.is_optional) - Number(b.is_optional) || a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  );
}

/**
 * Rows the fee table shows for a term: every active item, plus any inactive item that
 * already has a price in this term (so it can still be seen and cleared). Inactive items
 * with no price are left out: they are not offered for new pricing.
 */
export function gridItems(items: FeeItem[], structures: FeeStructure[]): FeeItem[] {
  const priced = new Set(structures.map((s) => s.fee_item));
  return sortItems(items.filter((i) => i.is_active || priced.has(i.id)));
}

export const cellKey = (item: number, grade: Grade) => `${item}:${grade}`;

/** Grades whose fee table is frozen because invoices exist for them this term. */
export function lockedGrades(structures: FeeStructure[]): Set<Grade> {
  return new Set(structures.filter((s) => s.locked).map((s) => s.grade));
}

export type FeeChange =
  | { op: "create"; key: string; item: number; grade: Grade; amount: string }
  | { op: "update"; key: string; item: number; grade: Grade; id: number; amount: string }
  | { op: "delete"; key: string; item: number; grade: Grade; id: number };

export type FeeGridDiff = {
  changes: FeeChange[];
  /** Cells holding something that isn't a valid amount, and why. */
  invalid: Map<string, MoneyProblem>;
};

/**
 * What saving the table would do. `values` maps cellKey -> what is typed. An empty
 * cell means "no fee": clearing a priced cell deletes its row; an empty unpriced cell
 * is left alone. Locked grades are never touched, whatever is typed.
 */
export function diffFeeGrid(
  items: FeeItem[],
  structures: FeeStructure[],
  values: Record<string, string>,
): FeeGridDiff {
  const saved = new Map(structures.map((s) => [cellKey(s.fee_item, s.grade), s]));
  const locked = lockedGrades(structures);
  const changes: FeeChange[] = [];
  const invalid = new Map<string, MoneyProblem>();
  for (const item of items) {
    for (const grade of GRADES) {
      if (locked.has(grade)) continue;
      const key = cellKey(item.id, grade);
      const row = saved.get(key);
      const typed = values[key];
      if (typed === undefined) continue;
      const parsed = parseMoney(typed);
      if (!parsed.ok) {
        // Unchanged bad text can't exist (saved rows are valid), so this is always an edit.
        invalid.set(key, parsed.problem);
        continue;
      }
      if (parsed.empty) {
        if (row) changes.push({ op: "delete", key, item: item.id, grade, id: row.id });
        continue;
      }
      if (!row) {
        // Inactive items can't get new prices; the cell is read-only, but don't trust that.
        if (item.is_active) changes.push({ op: "create", key, item: item.id, grade, amount: parsed.api });
      } else if (parsed.cents !== toCents(row.amount)) {
        changes.push({ op: "update", key, item: item.id, grade, id: row.id, amount: parsed.api });
      }
    }
  }
  return { changes, invalid };
}

/** The value a cell would show for a saved row ("18500.00" -> "18,500"), or "" for no row. */
export function initialValues(items: FeeItem[], structures: FeeStructure[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const item of items) for (const grade of GRADES) values[cellKey(item.id, grade)] = "";
  for (const s of structures) values[cellKey(s.fee_item, s.grade)] = centsToInput(toCents(s.amount));
  return values;
}

/**
 * Like Promise.allSettled, but at most `limit` calls run at once. Results keep input order.
 * The fee grid's first save can be 60+ writes; the server serialises them per term anyway,
 * so firing them all at once only risks a phone's flaky connection, not speed.
 */
export async function settleLimited<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}
