/**
 * Pure rules behind the bursar's payment screens: what a form must hold before it is sent,
 * where a server error belongs, how much of a payment becomes credit, and the date and key
 * helpers. No React and no network, so each rule is unit-tested in payments.test.ts.
 * The server re-checks everything; these checks only save a round trip and say it sooner.
 */
import { site } from "@/content/site";
import { ApiError, type Payment, type PaymentInput, type PaymentMethod } from "@/lib/api";
import { parseMoney, toCents, type Cents, type MoneyProblem } from "@/lib/money";

export const PAYMENT_METHODS: PaymentMethod[] = ["cash", "mpesa", "bank", "cheque"];

/** M-Pesa and bank can be split between siblings (they share one reference namespace). */
export const SPLITTABLE: ReadonlySet<PaymentMethod> = new Set(["mpesa", "bank"]);

/** Cash may have no reference; every other method must carry one. */
export const referenceRequired = (method: PaymentMethod) => method !== "cash";

/** Matches REFERENCE_MAX_LENGTH on the backend, after normalising. */
export const REFERENCE_MAX_LENGTH = 60;

/** What the form holds, exactly as typed. */
export type PaymentFormValues = {
  amount: string;
  method: PaymentMethod;
  reference: string;
  paidOn: string;
  note: string;
  split: boolean;
  transactionTotal: string;
};

export type PaymentField = "amount" | "method" | "reference" | "paid_on" | "note" | "transaction_total";

export type PaymentProblem =
  | { field: "amount" | "transaction_total"; kind: "money"; problem: MoneyProblem }
  | { field: "amount" | "transaction_total"; kind: "required" }
  | { field: "transaction_total"; kind: "belowAmount" }
  | { field: "reference"; kind: "required" | "mpesaFormat" | "tooLong" }
  | { field: "paid_on"; kind: "required" | "future" };

/** Field order on screen: the first problem in this order gets focus. */
export const FIELD_ORDER: PaymentField[] = ["amount", "method", "reference", "transaction_total", "paid_on", "note"];

/** "YYYY-MM-DD" for the given instant in the school's time zone (not the browser's, not UTC). */
export function schoolToday(now: Date = new Date()): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: site.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * A fresh Idempotency-Key. crypto.randomUUID only exists on https and localhost, so fall back
 * to getRandomValues (available everywhere) for a school LAN served over plain http.
 */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The reference as the server will store it, for the M-Pesa length check: no blanks, upper-case. */
const compact = (s: string) => s.replace(/[\s​-‍⁠﻿]/g, "").toUpperCase();

/** Length as the server counts it: M-Pesa/bank lose every blank, cheque/cash have blanks collapsed. */
const normalisedLength = (method: PaymentMethod, s: string) =>
  (SPLITTABLE.has(method) ? compact(s) : s.normalize("NFKC").replace(/\s+/g, " ").trim()).length;

/**
 * The reference rule shared by payments and expenses (the server applies the same
 * normalise_reference to both): required for M-Pesa, bank and cheque; an M-Pesa code is 10
 * letters and digits once blanks are gone; at most 60 characters as the server stores it.
 */
export function referenceProblem(method: PaymentMethod, reference: string): "required" | "mpesaFormat" | "tooLong" | null {
  const ref = reference.trim();
  if (referenceRequired(method) && !ref) return "required";
  if (method === "mpesa" && !/^[A-Z0-9]{10}$/.test(compact(ref))) return "mpesaFormat";
  if (normalisedLength(method, ref) > REFERENCE_MAX_LENGTH) return "tooLong";
  return null;
}

/**
 * Checks the form. Returns the problems in screen order, and the exact API body when there
 * are none. `today` is the school's date (schoolToday()), so "future" is judged in Nairobi.
 */
export function checkPayment(
  student: number,
  v: PaymentFormValues,
  today: string,
): { problems: PaymentProblem[]; input?: PaymentInput } {
  const problems: PaymentProblem[] = [];
  const amount = parseMoney(v.amount);
  if (!amount.ok) problems.push({ field: "amount", kind: "money", problem: amount.problem });
  else if (amount.empty) problems.push({ field: "amount", kind: "required" });

  const reference = v.reference.trim();
  const refProblem = referenceProblem(v.method, reference);
  if (refProblem) problems.push({ field: "reference", kind: refProblem });

  const split = v.split && SPLITTABLE.has(v.method);
  let total: ReturnType<typeof parseMoney> | undefined;
  if (split) {
    total = parseMoney(v.transactionTotal);
    if (!total.ok) problems.push({ field: "transaction_total", kind: "money", problem: total.problem });
    else if (total.empty) problems.push({ field: "transaction_total", kind: "required" });
    else if (amount.ok && !amount.empty && total.cents < amount.cents)
      problems.push({ field: "transaction_total", kind: "belowAmount" });
  }

  if (!v.paidOn) problems.push({ field: "paid_on", kind: "required" });
  else if (v.paidOn > today) problems.push({ field: "paid_on", kind: "future" });

  if (problems.length || !amount.ok || amount.empty) return { problems };
  const input: PaymentInput = { student, amount: amount.api, method: v.method, paid_on: v.paidOn };
  if (reference) input.reference = reference;
  const note = v.note.trim();
  if (note) input.note = note;
  if (split && total?.ok && !total.empty) input.transaction_total = total.api;
  return { problems, input };
}

export type ServerProblem =
  /** Field messages from a 400, to show under each field; `form` for the rest. */
  | { kind: "fields"; fields: Partial<Record<PaymentField, string>>; form: string }
  /** This form's key already made a receipt with other details (a lost response, then an edit). */
  | { kind: "keyUsed"; message: string }
  /** This form's key made a receipt that has since been voided. */
  | { kind: "keyVoided"; receiptNumber: string }
  /** No answer, or a server fault: the payment may or may not be saved. Retry with the same key. */
  | { kind: "unknown" }
  /** Anything else (403, 401...): the caller shows a general message. */
  | { kind: "other" };

const messages = (v: unknown) => [v].flat().filter((m): m is string => typeof m === "string").join(" ");

/** What a failed idempotent create (a receipt or a voucher) means for the form that sent it. */
export type RecordProblem<F extends string> =
  | { kind: "fields"; fields: Partial<Record<F, string>>; form: string }
  | { kind: "keyUsed"; message: string }
  /** `number` is the voided document's number (receipt or voucher), "" if the server sent none. */
  | { kind: "keyVoided"; number: string }
  | { kind: "unknown" }
  | { kind: "other" };

/**
 * Sorts a failed idempotent create into what the form should do next. `fields` are the form's
 * own field names (a server message for any other key goes to the form-level line);
 * `numberKey` is where a 409 carries the voided document's number.
 */
export function classifyRecordError<F extends string>(err: unknown, fields: readonly F[], numberKey: string): RecordProblem<F> {
  if (err instanceof TypeError) return { kind: "unknown" };
  if (!(err instanceof ApiError)) return { kind: "other" };
  if (err.status >= 500) return { kind: "unknown" };
  const data = err.data && typeof err.data === "object" ? (err.data as Record<string, unknown>) : {};
  if (err.status === 409) return { kind: "keyVoided", number: typeof data[numberKey] === "string" ? (data[numberKey] as string) : "" };
  if (err.status !== 400) return { kind: "other" };
  if ("idempotency_key" in data) return { kind: "keyUsed", message: messages(data.idempotency_key) };
  const found: Partial<Record<F, string>> = {};
  const rest: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    const msg = messages(v);
    if (!msg) continue;
    if ((fields as readonly string[]).includes(k)) found[k as F] = msg;
    else rest.push(msg);
  }
  return { kind: "fields", fields: found, form: rest.join(" ") };
}

/** Sorts a failed recordPayment into what the form should do next. */
export function classifyPaymentError(err: unknown): ServerProblem {
  const p = classifyRecordError(err, FIELD_ORDER, "receipt_number");
  return p.kind === "keyVoided" ? { kind: "keyVoided", receiptNumber: p.number } : p;
}

/**
 * How a payment would land, given the account balance now (positive = owed, negative = credit
 * the school already holds). Mirrors the server: money pays what is owed, the rest is credit.
 */
export function creditPreview(amount: Cents, balance: Cents): { pays: Cents; credit: Cents } {
  const owed = Math.max(balance, 0);
  const pays = Math.min(amount, owed);
  return { pays, credit: amount - pays };
}

/** Count and total of open (non-void) payments, overall and per method, for the list header. */
export function paymentTotals(payments: Pick<Payment, "amount" | "method" | "voided">[]) {
  const byMethod = new Map<Payment["method"], { count: number; total: Cents }>();
  let total = 0;
  let count = 0;
  for (const p of payments) {
    if (p.voided) continue;
    const c = toCents(p.amount);
    total += c;
    count += 1;
    const m = byMethod.get(p.method) ?? { count: 0, total: 0 };
    m.count += 1;
    m.total += c;
    byMethod.set(p.method, m);
  }
  return { count, total, byMethod };
}

/** Case-insensitive match on student name, admission no., receipt number or reference. */
export function matchesPayment(p: Pick<Payment, "student" | "receipt_number" | "reference">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [p.student.name, p.student.username, p.receipt_number, p.reference].join(" ").toLowerCase();
  // Every word must appear somewhere, so "amy RCT-2027" narrows to Amy's receipts.
  return q.split(/\s+/).every((w) => hay.includes(w));
}

/** First day of the month of a "YYYY-MM-DD" date. */
export const monthStart = (day: string) => `${day.slice(0, 8)}01`;

/** A "YYYY-MM-DD" that is a real calendar date, or null. Used to read dates from the URL. */
export function validDay(s: string | null): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}
