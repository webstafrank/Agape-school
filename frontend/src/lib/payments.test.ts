import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import {
  checkPayment,
  classifyPaymentError,
  creditPreview,
  matchesPayment,
  monthStart,
  newIdempotencyKey,
  paymentTotals,
  schoolToday,
  validDay,
  type PaymentFormValues,
} from "./payments";

const TODAY = "2027-05-10";
const form = (o: Partial<PaymentFormValues> = {}): PaymentFormValues => ({
  amount: "5,000",
  method: "cash",
  reference: "",
  paidOn: TODAY,
  note: "",
  split: false,
  transactionTotal: "",
  ...o,
});
const kinds = (v: PaymentFormValues) => checkPayment(31, v, TODAY).problems.map((p) => `${p.field}:${p.kind}`);

afterEach(() => vi.unstubAllGlobals());

describe("schoolToday", () => {
  it("uses Nairobi's date, not UTC or the browser's", () => {
    // 22:30 UTC on 9 May is 01:30 on 10 May in Nairobi (UTC+3).
    expect(schoolToday(new Date("2027-05-09T22:30:00Z"))).toBe("2027-05-10");
    expect(schoolToday(new Date("2027-05-09T20:59:00Z"))).toBe("2027-05-09");
  });
});

describe("newIdempotencyKey", () => {
  it("gives a different v4 UUID each time", () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newIdempotencyKey()).not.toBe(a);
  });

  it("still works over plain http, where randomUUID is missing", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (b: Uint8Array) => real.getRandomValues(b) });
    expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("checkPayment", () => {
  it("builds the exact API body for a cash payment, leaving blanks out", () => {
    expect(checkPayment(31, form({ amount: "KES 18,500.5", note: "  " }), TODAY)).toEqual({
      problems: [],
      input: { student: 31, amount: "18500.50", method: "cash", paid_on: TODAY },
    });
  });

  it("needs a reference for M-Pesa, bank and cheque but not cash", () => {
    expect(kinds(form({ method: "cash" }))).toEqual([]);
    expect(kinds(form({ method: "bank" }))).toEqual(["reference:required"]);
    expect(kinds(form({ method: "cheque", reference: "  " }))).toEqual(["reference:required"]);
    expect(kinds(form({ method: "mpesa" }))).toEqual(["reference:required"]);
  });

  it("wants a 10-character M-Pesa code, ignoring case and blanks as the server does", () => {
    expect(kinds(form({ method: "mpesa", reference: "SGK3H7Q2L" }))).toEqual(["reference:mpesaFormat"]);
    expect(kinds(form({ method: "mpesa", reference: "SGK3H7Q2LX9" }))).toEqual(["reference:mpesaFormat"]);
    expect(kinds(form({ method: "mpesa", reference: "SGK3-H7Q2L" }))).toEqual(["reference:mpesaFormat"]);
    expect(checkPayment(31, form({ method: "mpesa", reference: " sgk3 h7q2lx " }), TODAY).input?.reference).toBe("sgk3 h7q2lx");
  });

  it("refuses a reference the server would find too long once normalised", () => {
    expect(kinds(form({ method: "bank", reference: "A".repeat(61) }))).toEqual(["reference:tooLong"]);
    // Blanks don't count for a bank reference, so 60 letters spread out is fine.
    expect(kinds(form({ method: "bank", reference: "AB ".repeat(30) }))).toEqual([]);
    expect(kinds(form({ method: "cheque", reference: "1".repeat(60) }))).toEqual([]);
  });

  it("names the amount problem and never sends a bad amount", () => {
    expect(kinds(form({ amount: "" }))).toEqual(["amount:required"]);
    expect(kinds(form({ amount: "0" }))).toEqual(["amount:money"]);
    expect(kinds(form({ amount: "-50" }))).toEqual(["amount:money"]);
    expect(kinds(form({ amount: "12.345" }))).toEqual(["amount:money"]);
    expect(kinds(form({ amount: "abc" }))).toEqual(["amount:money"]);
    expect(checkPayment(31, form({ amount: "abc" }), TODAY).input).toBeUndefined();
  });

  it("refuses a future date in the school's calendar", () => {
    expect(kinds(form({ paidOn: "2027-05-11" }))).toEqual(["paid_on:future"]);
    expect(kinds(form({ paidOn: "" }))).toEqual(["paid_on:required"]);
    expect(kinds(form({ paidOn: "2027-05-09" }))).toEqual([]);
  });

  it("sends a transaction total only for a split M-Pesa or bank payment", () => {
    const split = form({ method: "mpesa", reference: "SGK3H7Q2LX", split: true, transactionTotal: "10,000" });
    expect(checkPayment(31, split, TODAY).input?.transaction_total).toBe("10000.00");
    expect(kinds({ ...split, transactionTotal: "" })).toEqual(["transaction_total:required"]);
    expect(kinds({ ...split, transactionTotal: "4,999.99" })).toEqual(["transaction_total:belowAmount"]);
    expect(kinds({ ...split, transactionTotal: "5000" })).toEqual([]);
    // A leftover tick from M-Pesa doesn't leak into a cash or cheque payment.
    expect(checkPayment(31, { ...split, method: "cash", reference: "" }, TODAY).input).not.toHaveProperty("transaction_total");
    expect(checkPayment(31, { ...split, method: "cheque", reference: "000123" }, TODAY).input).not.toHaveProperty("transaction_total");
    // Unticked: no total, even if one was typed earlier.
    expect(checkPayment(31, { ...split, split: false }, TODAY).input).not.toHaveProperty("transaction_total");
  });

  it("lists every problem in screen order", () => {
    expect(kinds(form({ amount: "", method: "bank", paidOn: "2030-01-01" }))).toEqual([
      "amount:required",
      "reference:required",
      "paid_on:future",
    ]);
  });
});

describe("classifyPaymentError", () => {
  it("puts field messages on their fields and the rest on the form", () => {
    const err = new ApiError(400, {
      reference: ["M-Pesa SGK3H7Q2LX is already on receipt RCT-2027-00004 (M-Pesa, 02 May 2027) for this student."],
      amount: "at most 2,000.00 is left.",
      non_field_errors: ["Something general."],
    });
    expect(classifyPaymentError(err)).toEqual({
      kind: "fields",
      fields: {
        reference: "M-Pesa SGK3H7Q2LX is already on receipt RCT-2027-00004 (M-Pesa, 02 May 2027) for this student.",
        amount: "at most 2,000.00 is left.",
      },
      form: "Something general.",
    });
  });

  it("knows a reused key from a voided one", () => {
    expect(classifyPaymentError(new ApiError(400, { idempotency_key: ["already used for receipt RCT-2027-00009"] }))).toEqual({
      kind: "keyUsed",
      message: "already used for receipt RCT-2027-00009",
    });
    expect(classifyPaymentError(new ApiError(409, { idempotency_key: ["voided"], receipt_number: "RCT-2027-00009" }))).toEqual({
      kind: "keyVoided",
      receiptNumber: "RCT-2027-00009",
    });
  });

  it("treats no answer and server faults as 'maybe saved'", () => {
    expect(classifyPaymentError(new TypeError("Failed to fetch"))).toEqual({ kind: "unknown" });
    expect(classifyPaymentError(new ApiError(502, null))).toEqual({ kind: "unknown" });
    expect(classifyPaymentError(new ApiError(403, { detail: "no" }))).toEqual({ kind: "other" });
  });
});

describe("creditPreview", () => {
  it("pays what is owed first and keeps the rest as credit", () => {
    expect(creditPreview(500_000, 2_300_000)).toEqual({ pays: 500_000, credit: 0 });
    expect(creditPreview(2_300_000, 2_300_000)).toEqual({ pays: 2_300_000, credit: 0 });
    expect(creditPreview(2_500_000, 2_300_000)).toEqual({ pays: 2_300_000, credit: 200_000 });
    // Nothing owed, or credit already held: all of it is credit.
    expect(creditPreview(100_000, 0)).toEqual({ pays: 0, credit: 100_000 });
    expect(creditPreview(100_000, -50_000)).toEqual({ pays: 0, credit: 100_000 });
  });
});

describe("paymentTotals", () => {
  it("adds open payments exactly, per method, leaving voids out", () => {
    const t = paymentTotals([
      { amount: "0.10", method: "cash", voided: false },
      { amount: "0.20", method: "cash", voided: false },
      { amount: "9999.00", method: "cash", voided: true },
      { amount: "18500.00", method: "mpesa", voided: false },
    ]);
    expect(t.count).toBe(3);
    expect(t.total).toBe(1_850_030);
    expect(t.byMethod.get("cash")).toEqual({ count: 2, total: 30 });
    expect(t.byMethod.get("mpesa")).toEqual({ count: 1, total: 1_850_000 });
  });
});

describe("matchesPayment", () => {
  const p = { student: { id: 1, name: "Amy Kamau", username: "ADM-31" }, receipt_number: "RCT-2027-00004", reference: "SGK3H7Q2LX" };
  it("matches every word against name, admission no., receipt and reference", () => {
    expect(matchesPayment(p, "")).toBe(true);
    expect(matchesPayment(p, "kamau amy")).toBe(true);
    expect(matchesPayment(p, "adm-31")).toBe(true);
    expect(matchesPayment(p, "rct-2027-00004")).toBe(true);
    expect(matchesPayment(p, "sgk3")).toBe(true);
    expect(matchesPayment(p, "amy ben")).toBe(false);
  });
});

describe("dates from the URL", () => {
  it("accepts only real calendar days", () => {
    expect(validDay("2027-02-28")).toBe("2027-02-28");
    expect(validDay("2027-02-30")).toBeNull();
    expect(validDay("2027-2-3")).toBeNull();
    expect(validDay("tomorrow")).toBeNull();
    expect(validDay(null)).toBeNull();
    expect(monthStart("2027-05-10")).toBe("2027-05-01");
  });
});
