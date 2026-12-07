/**
 * Pure rules behind the bursar's expense screens: what the record form must hold before it is
 * sent, how the list reads and writes its URL filters, and how a description is previewed.
 * No React and no network, so each rule is unit-tested in expenses.test.ts. The server
 * re-checks everything (docs/finance.md, "Expenses and expense categories"); these checks
 * only say it sooner and in plain words.
 */
import type { ExpenseCategory, ExpenseFilters, ExpenseInput, ExpenseMethod } from "@/lib/api";
import { parseMoney, type MoneyProblem } from "@/lib/money";
import { monthStart, PAYMENT_METHODS, referenceProblem, validDay } from "@/lib/payments";

/** Same four methods as payments, in the same order. */
export const EXPENSE_METHODS: ExpenseMethod[] = PAYMENT_METHODS;

/** Backend limits (finance/models.py): payee 200, description 500, receipt link 500 characters. */
export const PAYEE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 500;
export const RECEIPT_URL_MAX_LENGTH = 500;
/** The earliest paid_on the server accepts. */
export const EARLIEST_DAY = "2000-01-01";

/** What the form holds, exactly as typed. `category` is the picked id as a string ("" = none). */
export type ExpenseFormValues = {
  category: string;
  amount: string;
  method: ExpenseMethod;
  reference: string;
  paidOn: string;
  payee: string;
  description: string;
  receiptUrl: string;
};

export type ExpenseField = "category" | "amount" | "payee" | "method" | "reference" | "paid_on" | "description" | "receipt_url";

/** Field order on screen: the first problem in this order gets focus. */
export const EXPENSE_FIELD_ORDER: ExpenseField[] = [
  "category", "amount", "payee", "method", "reference", "paid_on", "description", "receipt_url",
];

export type ExpenseProblem =
  | { field: "amount"; kind: "money"; problem: MoneyProblem }
  | { field: "category" | "amount" | "payee" | "description" | "paid_on"; kind: "required" }
  | { field: "payee" | "description" | "receipt_url"; kind: "tooLong" }
  | { field: "reference"; kind: "required" | "mpesaFormat" | "tooLong" }
  | { field: "paid_on"; kind: "future" | "tooEarly" }
  | { field: "receipt_url"; kind: "format" };

/**
 * Text as the server measures it: NFKC, invisible format characters gone, blanks collapsed.
 * Only used to tell "blank" and "too long" apart before sending; the server stores its own form.
 */
const tidy = (s: string) => s.normalize("NFKC").replace(/[­​-‏⁠﻿]/g, "").replace(/[^\S\n]+/g, " ").trim();

/**
 * A receipt link the server could accept: https, a real host, no blanks or hidden characters,
 * no user:password@ and no backslash (the server refuses those because a browser might open a
 * different host from the one checked). The allowed-host rule itself is the server's.
 */
export function receiptUrlLooksValid(url: string): boolean {
  if (/[\s\\@­​-‏⁠﻿]/.test(url)) return false;
  if (!/^https:\/\//i.test(url)) return false;
  try {
    return new URL(url).hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Checks the form. Returns the problems in screen order, and the exact API body when there
 * are none. `today` is the school's date (schoolToday()), so "future" is judged in Nairobi.
 */
export function checkExpense(v: ExpenseFormValues, today: string): { problems: ExpenseProblem[]; input?: ExpenseInput } {
  const problems: ExpenseProblem[] = [];
  const category = /^[1-9]\d{0,9}$/.test(v.category) ? Number(v.category) : null;
  if (category === null) problems.push({ field: "category", kind: "required" });

  const amount = parseMoney(v.amount);
  if (!amount.ok) problems.push({ field: "amount", kind: "money", problem: amount.problem });
  else if (amount.empty) problems.push({ field: "amount", kind: "required" });

  const payee = v.payee.trim();
  if (!tidy(payee)) problems.push({ field: "payee", kind: "required" });
  else if (tidy(payee).length > PAYEE_MAX_LENGTH) problems.push({ field: "payee", kind: "tooLong" });

  const reference = v.reference.trim();
  const refProblem = referenceProblem(v.method, reference);
  if (refProblem) problems.push({ field: "reference", kind: refProblem });

  if (!v.paidOn) problems.push({ field: "paid_on", kind: "required" });
  else if (v.paidOn > today) problems.push({ field: "paid_on", kind: "future" });
  else if (v.paidOn < EARLIEST_DAY) problems.push({ field: "paid_on", kind: "tooEarly" });

  // Line breaks are kept (an itemised list must survive); only the ends are trimmed.
  const description = v.description.replace(/\r\n?/g, "\n").trim();
  if (!tidy(description)) problems.push({ field: "description", kind: "required" });
  else if (description.length > DESCRIPTION_MAX_LENGTH) problems.push({ field: "description", kind: "tooLong" });

  const receiptUrl = v.receiptUrl.trim();
  if (receiptUrl.length > RECEIPT_URL_MAX_LENGTH) problems.push({ field: "receipt_url", kind: "tooLong" });
  else if (receiptUrl && !receiptUrlLooksValid(receiptUrl)) problems.push({ field: "receipt_url", kind: "format" });

  if (problems.length || category === null || !amount.ok || amount.empty) return { problems };
  const input: ExpenseInput = { category, amount: amount.api, method: v.method, paid_on: v.paidOn, payee, description };
  if (reference) input.reference = reference;
  if (receiptUrl) input.receipt_url = receiptUrl;
  return { problems, input };
}

// --- The list's URL filters -------------------------------------------------------

export const EXPENSE_STATUSES = ["all", "open", "voided"] as const;
export const RECEIPT_FILTERS = ["all", "has", "missing"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export type ReceiptFilter = (typeof RECEIPT_FILTERS)[number];

/** The payee search box is capped well below the server's 400-character refusal. */
export const PAYEE_SEARCH_MAX = 100;

export type ExpenseListFilters = {
  from: string;
  to: string;
  category: number | null;
  method: ExpenseMethod | "";
  status: ExpenseStatus;
  receipt: ReceiptFilter;
  payee: string;
};

const pick = <T extends string>(allowed: readonly T[], raw: string | null, fallback: T): T =>
  raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;

export const defaultExpenseFilters = (today: string): ExpenseListFilters => ({
  from: monthStart(today), to: today, category: null, method: "", status: "all", receipt: "all", payee: "",
});

/** Reads the filters from the URL; anything malformed falls back to the default (this month, everything). */
export function readExpenseFilters(params: URLSearchParams, today: string): ExpenseListFilters {
  const d = defaultExpenseFilters(today);
  const rawCategory = params.get("category") ?? "";
  return {
    from: validDay(params.get("from")) ?? d.from,
    to: validDay(params.get("to")) ?? d.to,
    category: /^[1-9]\d{0,9}$/.test(rawCategory) ? Number(rawCategory) : null,
    method: pick<ExpenseMethod | "">(EXPENSE_METHODS, params.get("method"), ""),
    status: pick(EXPENSE_STATUSES, params.get("status"), "all"),
    receipt: pick(RECEIPT_FILTERS, params.get("receipt"), "all"),
    payee: (params.get("payee") ?? "").slice(0, PAYEE_SEARCH_MAX),
  };
}

/** The query string for some filters, defaults left out, so a plain list has a plain URL. */
export function expenseFiltersQuery(f: ExpenseListFilters, today: string): string {
  const d = defaultExpenseFilters(today);
  const q = new URLSearchParams();
  if (f.from !== d.from) q.set("from", f.from);
  if (f.to !== d.to) q.set("to", f.to);
  if (f.category !== null) q.set("category", String(f.category));
  if (f.method) q.set("method", f.method);
  if (f.status !== "all") q.set("status", f.status);
  if (f.receipt !== "all") q.set("receipt", f.receipt);
  if (f.payee.trim()) q.set("payee", f.payee);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** The API filters for the list and the summary (the same object for both, so the totals match the rows). */
export function toApiFilters(f: ExpenseListFilters): ExpenseFilters {
  const out: ExpenseFilters = { date_from: f.from, date_to: f.to };
  if (f.category !== null) out.category = f.category;
  if (f.method) out.method = f.method;
  if (f.status !== "all") out.voided = f.status === "voided";
  if (f.receipt !== "all") out.has_receipt = f.receipt === "has";
  const payee = f.payee.trim();
  if (payee) out.payee = payee;
  return out;
}

/** How many filters differ from the default (the date range counts once), for the phone "Filters" button. */
export function activeFilterCount(f: ExpenseListFilters, today: string): number {
  const d = defaultExpenseFilters(today);
  return [
    f.from !== d.from || f.to !== d.to,
    f.category !== null,
    f.method !== "",
    f.status !== "all",
    f.receipt !== "all",
    f.payee.trim() !== "",
  ].filter(Boolean).length;
}

export const EXPENSES_PATH = "/portal/bursar/expenses";
const LAST_QUERY_KEY = "agape.expenses.lastQuery";

/**
 * Remembers the list's filters for this tab, so "All expenses" on a voucher goes back to the
 * list the bursar came from. Only filter values are kept (the query the URL already shows),
 * never anything typed into a form; sessionStorage ends with the tab.
 */
export function rememberListQuery(query: string): void {
  try {
    window.sessionStorage.setItem(LAST_QUERY_KEY, query);
  } catch {
    // Storage off (private mode, quota): the link simply goes to the default list.
  }
}

/**
 * The list URL with the remembered filters, re-read through readExpenseFilters so anything
 * stale or tampered with falls back to the defaults like a typed URL would.
 */
export function lastListHref(today: string): string {
  let raw = "";
  try {
    raw = window.sessionStorage.getItem(LAST_QUERY_KEY) ?? "";
  } catch {
    raw = "";
  }
  const f = readExpenseFilters(new URLSearchParams(raw.replace(/^\?/, "")), today);
  return `${EXPENSES_PATH}${expenseFiltersQuery(f, today)}`;
}

/** True when the list shows exactly the receipts the bursar still has to chase. */
export const isChaseView = (f: ExpenseListFilters) => f.status === "open" && f.receipt === "missing";

/**
 * Categories for the filter: active ones first, then inactive (still shown, because old
 * expenses keep them), each group by name.
 */
export function sortCategories<T extends Pick<ExpenseCategory, "name" | "is_active">>(list: T[]): T[] {
  return [...list].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
}

/** First line of a description for a list row, and how many more lines it has. */
export function descriptionPreview(description: string): { first: string; more: number } {
  const lines = description.split("\n").map((l) => l.trim()).filter(Boolean);
  return { first: lines[0] ?? "", more: Math.max(lines.length - 1, 0) };
}
