/** Test fixtures for the bursar finance screens. */
import { vi, type Mock } from "vitest";
import type {
  BalanceRow, FeeItem, FeeStructure, FinanceSetupStatus, FinanceStudent, Grade, Invoice, InvoiceLine, Payment, Receipt, Statement, Term,
} from "@/lib/api";

export const FINANCE_METHODS = [
  "terms", "setupStatus", "feeItems", "createFeeItem", "updateFeeItem", "deleteFeeItem",
  "feeStructures", "createFeeStructure", "updateFeeStructure", "deleteFeeStructure", "copyFees",
  "students", "feeOptions", "addFeeOption", "removeFeeOption",
  "invoices", "invoice", "generateInvoices", "addInvoiceLine", "voidInvoice",
  "payments", "payment", "recordPayment", "voidPayment", "statement", "myStatement", "myReceipts", "myReceipt",
  "cashbook", "balances", "cashbookCsv", "balancesCsv",
] as const;

export type FinanceMock = Record<(typeof FINANCE_METHODS)[number], Mock>;

/**
 * One shared mock of `financeApi`. Tests wire it in with
 *   vi.mock("@/lib/api", async (orig) => ({ ...(await orig()), financeApi: (await import("@/test/finance")).finance }))
 * and call resetFinanceMock() in beforeEach for sensible defaults.
 */
export const finance = Object.fromEntries(FINANCE_METHODS.map((k) => [k, vi.fn()])) as FinanceMock;

export function resetFinanceMock() {
  for (const k of FINANCE_METHODS) finance[k].mockReset();
  finance.terms.mockResolvedValue([TERM_1, TERM_2]);
  finance.setupStatus.mockImplementation(async (term: number) => setupStatus({ term }));
  finance.feeItems.mockResolvedValue(ITEMS);
  finance.feeStructures.mockResolvedValue([]);
  finance.feeOptions.mockResolvedValue([]);
  finance.invoices.mockResolvedValue([]);
  finance.students.mockResolvedValue([]);
  finance.payments.mockResolvedValue([]);
}

export const TERM_1: Term = {
  id: 1, year: 2027, name: "term-1", label: "Term 1 2027", start_date: "2027-01-04", end_date: "2027-04-01",
  is_current: false, results_published: false,
};
export const TERM_2: Term = {
  id: 2, year: 2027, name: "term-2", label: "Term 2 2027", start_date: "2027-04-26", end_date: "2027-08-01",
  is_current: true, results_published: false,
};

export const setupStatus = (o: Partial<FinanceSetupStatus> = {}): FinanceSetupStatus => ({
  term: TERM_2.id, active_items: 4, active_optional_items: 2, grades_priced: [], grades_locked: [], grades_with_students: [], students_to_invoice: 0, opt_ins: 0, open_invoices: 0, ...o,
});

export const item = (o: Partial<FeeItem> & Pick<FeeItem, "id" | "name">): FeeItem => ({
  description: "", is_optional: false, is_active: true, sort_order: 0, in_use: false, ...o,
});

export const TUITION = item({ id: 1, name: "Tuition", in_use: true });
export const ACTIVITY = item({ id: 2, name: "Activity", sort_order: 1 });
export const LUNCH = item({ id: 3, name: "Lunch", is_optional: true, in_use: true });
export const TRANSPORT = item({ id: 4, name: "Transport", is_optional: true, sort_order: 1 });
export const ITEMS = [TUITION, ACTIVITY, LUNCH, TRANSPORT];

let nextId = 100;
export const fee = (fee_item: FeeItem, grade: Grade, amount: string, o: Partial<FeeStructure> = {}): FeeStructure => ({
  id: nextId++, term: TERM_2.id, term_label: TERM_2.label, grade, grade_label: grade, fee_item: fee_item.id,
  fee_item_name: fee_item.name, is_optional: fee_item.is_optional, amount, locked: false, ...o,
});

export const student = (id: number, name: string, cls: { id: number; name: string; grade: Grade } | null): FinanceStudent => ({
  id, username: `ADM-${id}`, name, school_class: cls ? { ...cls, grade_label: cls.grade, year: 2027 } : null,
});

export const line = (o: Partial<InvoiceLine> & Pick<InvoiceLine, "id" | "amount">): InvoiceLine => ({
  kind: "charge", description: "Tuition", fee_item: 1, fee_item_name: "Tuition", signed_amount: o.amount,
  created_at: "2027-04-27T07:00:00Z", created_by_name: "Bursara Example", ...o,
});

export const invoice = (o: Partial<Invoice> = {}): Invoice => ({
  id: 7, number: "INV-2027-00007",
  student: { id: 31, name: "Amy Kamau", username: "ADM-31" },
  school_class: { id: 5, name: "Grade 4 Blue" }, grade: "grade-4", grade_label: "Grade 4",
  term: { id: TERM_2.id, label: TERM_2.label, year: 2027 },
  issued_at: "2027-04-27T07:00:00Z", issued_by_name: "Bursara Example",
  lines: [line({ id: 1, amount: "18500.00" }), line({ id: 2, amount: "4500.00", description: "Lunch", fee_item: 3, fee_item_name: "Lunch" })],
  charges: "23000.00", discounts: "0.00", total: "23000.00",
  voided: false, voided_at: null, voided_by_name: null, void_reason: "",
  ...o,
});

/** A recorded payment: KES 18,500 cash for Amy, all of it paying INV-2027-00007. */
export const payment = (o: Partial<Payment> = {}): Payment => ({
  id: 4, receipt_number: "RCT-2027-00004",
  student: { id: 31, name: "Amy Kamau", username: "ADM-31" },
  amount: "18500.00", method: "cash", method_label: "Cash", reference: "", paid_on: "2027-05-10",
  transaction_total: null, received_by_name: "Bursara Example", note: "", created_at: "2027-05-10T06:15:00Z",
  voided: false, voided_at: null, voided_by_name: null, void_reason: "",
  allocation: { applied: [{ invoice: 7, invoice_number: "INV-2027-00007", term: { id: TERM_2.id, label: TERM_2.label }, amount: "18500.00" }], credit: "0.00" },
  ...o,
});

/** What a student is sent for their own receipt: no note, no void fields. */
export const receiptOf = (p: Payment): Receipt => ({
  id: p.id, receipt_number: p.receipt_number, student: p.student, amount: p.amount, method: p.method,
  method_label: p.method_label, reference: p.reference, paid_on: p.paid_on, transaction_total: p.transaction_total,
  received_by_name: p.received_by_name, created_at: p.created_at, allocation: p.allocation,
});

/** A statement with the given totals; owing terms as [term, balance] pairs. */
export const statement = (
  totals: Partial<Statement["totals"]> = {},
  owing: [Term, string][] = [],
): Statement => ({
  student: { id: 31, name: "Amy Kamau", username: "ADM-31", class: { id: 5, name: "Grade 4 Blue", grade: "grade-4", grade_label: "Grade 4", year: 2027 } },
  as_at: "2027-05-10",
  terms: owing.map(([t, balance]) => ({
    term: { id: t.id, label: t.label, year: t.year, start_date: t.start_date },
    billed: balance, paid: "0.00", balance, invoices: [],
  })),
  payments: [],
  ledger: [],
  totals: { billed: "0.00", paid: "0.00", balance: "0.00", credit: "0.00", ...totals },
});

/** One row of the balances report; every figure 0.00 unless given. */
export function balanceRow(over: Partial<BalanceRow> & { name: string; id: number }): BalanceRow {
  const { name, id, ...rest } = over;
  return {
    student: { id, name, admission_no: `ADM-${id}`, is_active: true },
    school_class: { id: 1, name: "Grade 4 Blue", grade: "grade-4", grade_label: "Grade 4", year: 2027 },
    billed: "0.00", paid: "0.00", term_outstanding: "0.00", arrears: "0.00", later: "0.00",
    outstanding: "0.00", credit: "0.00", balance: "0.00",
    ...rest,
  };
}
