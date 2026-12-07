/**
 * Finance reports: URL state, filters and exact totals. Pure functions, unit-tested.
 *
 * The cashbook's maths (periods, buckets, totals) is the server's; here we only read and write
 * the URL. The balances page loads one term's accounts once and filters/sorts/sums them here
 * (instant, and the class list comes from the data); the CSV download sends the same filters to
 * the server, which applies the same rules (backend finance/reports.py `balances`).
 */
import type { BalanceRow, BalanceSort, BalanceStatus, BalancesParams, CashbookParams, Grade, ReportPeriod } from "./api";
import { GRADES } from "./finance";
import { type Cents, sumCents, toCents } from "./money";
import { validDay } from "./payments";

export const REPORT_PERIODS: ReportPeriod[] = ["day", "week", "month", "term", "year"];
export const BALANCE_SORTS: BalanceSort[] = ["balance", "arrears", "name", "class"];
export const BALANCE_STATUSES: BalanceStatus[] = ["owing", "arrears", "credit", "clear"];
/** The server refuses dates outside these years (backend reports.MIN_YEAR / MAX_YEAR). */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

const ID = /^[1-9]\d{0,9}$/;
const has = <T extends string>(list: readonly T[], v: string | null): v is T => v !== null && (list as readonly string[]).includes(v);

function reportDay(raw: string | null): string | null {
  const d = validDay(raw);
  if (!d) return null;
  const year = Number(d.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR ? d : null;
}

// ----------------------------------------------------------------------------- cashbook

/** null date = today's period, null term = the server's default (the current term). */
export type CashbookView = { period: ReportPeriod; date: string | null; term: number | null };

/** Reads ?period=&date=&term=; anything malformed falls back to the default (this month). */
export function readCashbook(params: URLSearchParams): CashbookView {
  const raw = params.get("period");
  const period = has(REPORT_PERIODS, raw) ? raw : "month";
  const term = params.get("term") ?? "";
  return {
    period,
    date: period === "term" ? null : reportDay(params.get("date")),
    term: period === "term" && ID.test(term) ? Number(term) : null,
  };
}

/** The query string for a view, defaults left out ("" for this month). */
export function cashbookSearch(v: CashbookView): string {
  const q = new URLSearchParams();
  if (v.period !== "month") q.set("period", v.period);
  if (v.period === "term" ? v.term !== null : v.date !== null) {
    q.set(v.period === "term" ? "term" : "date", String(v.period === "term" ? v.term : v.date));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** What the API is asked for. */
export function cashbookParams(v: CashbookView): CashbookParams {
  if (v.period === "term") return v.term === null ? { period: "term" } : { period: "term", term: v.term };
  return v.date === null ? { period: v.period } : { period: v.period, date: v.date };
}

/** "2027-02-14" -> "2027-02" for a month input. */
export const monthValue = (day: string) => day.slice(0, 7);

/** "2027-02" (a month input) -> "2027-02-01"; anything else null. */
export function dayOfMonthValue(month: string): string | null {
  return /^\d{4}-\d{2}$/.test(month) ? reportDay(`${month}-01`) : null;
}

/** Years to offer: from the earliest term (or 5 years back) to next year, newest first. */
export function yearChoices(thisYear: number, termYears: number[]): number[] {
  const from = Math.max(MIN_YEAR, Math.min(thisYear - 5, ...termYears));
  const to = Math.min(MAX_YEAR, thisYear + 1);
  const out: number[] = [];
  for (let y = to; y >= from; y--) out.push(y);
  return out;
}

/** Bar length for a share of the largest line, as a whole percent; any non-zero amount shows at least 2%. */
export function barPercent(amount: string, largest: Cents): number {
  const cents = toCents(amount);
  if (cents <= 0 || largest <= 0) return 0;
  return Math.max(2, Math.round((cents * 100) / largest));
}

// ----------------------------------------------------------------------------- balances

export type BalancesView = {
  term: number | null;
  grade: Grade | null;
  cls: number | null;
  status: BalanceStatus | null;
  q: string;
  sort: BalanceSort;
};

export function readBalances(params: URLSearchParams): BalancesView {
  const term = params.get("term") ?? "";
  const cls = params.get("class") ?? "";
  const grade = params.get("grade");
  const status = params.get("status");
  const sort = params.get("sort");
  return {
    term: ID.test(term) ? Number(term) : null,
    grade: has(GRADES, grade) ? grade : null,
    cls: ID.test(cls) ? Number(cls) : null,
    status: has(BALANCE_STATUSES, status) ? status : null,
    q: dropControls(params.get("q") ?? "").slice(0, 100),
    sort: has(BALANCE_SORTS, sort) ? sort : "balance",
  };
}

export function balancesSearch(v: BalancesView): string {
  const q = new URLSearchParams();
  if (v.term !== null) q.set("term", String(v.term));
  if (v.grade) q.set("grade", v.grade);
  if (v.cls !== null) q.set("class", String(v.cls));
  if (v.status) q.set("status", v.status);
  if (v.q.trim()) q.set("q", v.q);
  if (v.sort !== "balance") q.set("sort", v.sort);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** The same filters for the server (CSV download), so the file holds exactly the rows on screen. */
export function balancesParams(v: BalancesView, term: number): BalancesParams {
  return {
    term,
    grade: v.grade ?? undefined,
    school_class: v.cls ?? undefined,
    status: v.status ?? undefined,
    q: v.q.trim() || undefined,
    sort: v.sort,
  };
}

const STATUS_TESTS: Record<BalanceStatus, (r: BalanceRow) => boolean> = {
  owing: (r) => toCents(r.balance) > 0,
  arrears: (r) => toCents(r.arrears) > 0,
  credit: (r) => toCents(r.credit) > 0,
  clear: (r) => toCents(r.balance) <= 0,
};

/** Drops the control characters the server refuses in ?q= (it allows tab, CR and LF), so a
 *  hand-made URL can't leave a search that makes every CSV download fail. */
export function dropControls(s: string): string {
  return [...s].filter((ch) => {
    const c = ch.charCodeAt(0);
    return !((c < 32 && ch !== "\t" && ch !== "\n" && ch !== "\r") || c === 127);
  }).join("");
}

/** Search words split on the union of JavaScript's and Python's whitespace (\s misses U+0085,
 *  Python's str.split misses U+FEFF); backend finance/reports.py SEARCH_BLANKS is the twin. */
const SEARCH_BLANKS = /[\s\u0085]+/;

/** Every word must appear in the name or admission number (as the server's ?q= does). */
export function matchesStudent(row: BalanceRow, q: string): boolean {
  const hay = `${row.student.name} ${row.student.admission_no}`.toLowerCase();
  return q.toLowerCase().split(SEARCH_BLANKS).filter(Boolean).slice(0, 5).every((w) => hay.includes(w));
}

export function filterBalances(rows: BalanceRow[], v: BalancesView): BalanceRow[] {
  return rows.filter(
    (r) =>
      (!v.grade || r.school_class?.grade === v.grade) &&
      (v.cls === null || r.school_class?.id === v.cls) &&
      (!v.status || STATUS_TESTS[v.status](r)) &&
      matchesStudent(r, v.q),
  );
}

// Plain code-point order on lower-cased text, exactly as Python sorts on the server, so the
// CSV lists rows in the same order as the screen (localeCompare differs on punctuation).
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: BalanceRow, b: BalanceRow) =>
  cmp(a.student.name.toLowerCase(), b.student.name.toLowerCase()) || cmp(a.student.admission_no, b.student.admission_no);
const gradeIndex = (r: BalanceRow) => (r.school_class ? GRADES.indexOf(r.school_class.grade) : Number.MAX_SAFE_INTEGER);

/** Same order as the server: largest balance first; arrears; name; school order of classes, no class last. */
export function sortBalances(rows: BalanceRow[], sort: BalanceSort): BalanceRow[] {
  const desc = (f: "balance" | "arrears") => (a: BalanceRow, b: BalanceRow) => toCents(b[f]) - toCents(a[f]);
  const compare: Record<BalanceSort, (a: BalanceRow, b: BalanceRow) => number> = {
    balance: (a, b) => desc("balance")(a, b) || byName(a, b),
    arrears: (a, b) => desc("arrears")(a, b) || desc("balance")(a, b) || byName(a, b),
    name: byName,
    class: (a, b) =>
      gradeIndex(a) - gradeIndex(b) ||
      cmp((a.school_class?.name ?? "").toLowerCase(), (b.school_class?.name ?? "").toLowerCase()) ||
      byName(a, b),
  };
  return [...rows].sort(compare[sort]);
}

export type BalanceTotals = {
  students: number;
  owing: number;
  withArrears: number;
  inCredit: number;
  billed: Cents;
  paid: Cents;
  termOutstanding: Cents;
  arrears: Cents;
  later: Cents;
  outstanding: Cents;
  credit: Cents;
  balance: Cents;
};

/** Exact totals of the rows shown (integer cents). */
export function balanceTotals(rows: BalanceRow[]): BalanceTotals {
  const sum = (f: keyof Omit<BalanceRow, "student" | "school_class">) => sumCents(rows.map((r) => r[f]));
  return {
    students: rows.length,
    owing: rows.filter(STATUS_TESTS.owing).length,
    withArrears: rows.filter(STATUS_TESTS.arrears).length,
    inCredit: rows.filter(STATUS_TESTS.credit).length,
    billed: sum("billed"),
    paid: sum("paid"),
    termOutstanding: sum("term_outstanding"),
    arrears: sum("arrears"),
    later: sum("later"),
    outstanding: sum("outstanding"),
    credit: sum("credit"),
    balance: sum("balance"),
  };
}

export type ClassOption = { id: number; name: string; grade: Grade };

/** The classes present in the rows (optionally of one grade), in school order. */
export function classOptions(rows: BalanceRow[], grade: Grade | null): ClassOption[] {
  const seen = new Map<number, ClassOption>();
  for (const r of rows) {
    const c = r.school_class;
    if (c && (!grade || c.grade === grade) && !seen.has(c.id)) seen.set(c.id, { id: c.id, name: c.name, grade: c.grade });
  }
  return [...seen.values()].sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || a.name.localeCompare(b.name));
}

/** Offers a downloaded file to the user (a temporary link, clicked and removed). */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the click has been handled, or some browsers cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
