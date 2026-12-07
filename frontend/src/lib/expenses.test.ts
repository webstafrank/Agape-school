import { describe, expect, it } from "vitest";
import {
  checkExpense,
  descriptionPreview,
  expenseFiltersQuery,
  activeFilterCount,
  isChaseView,
  lastListHref,
  rememberListQuery,
  readExpenseFilters,
  receiptUrlLooksValid,
  sortCategories,
  toApiFilters,
  type ExpenseFormValues,
} from "./expenses";
import { classifyRecordError } from "./payments";
import { ApiError } from "./api";

const TODAY = "2027-05-10";
const valid: ExpenseFormValues = {
  category: "2", amount: "12,500", method: "cash", reference: "", paidOn: TODAY,
  payee: "Mama Njeri Groceries", description: "2 bags of maize", receiptUrl: "",
};
const kinds = (v: Partial<ExpenseFormValues>) => checkExpense({ ...valid, ...v }, TODAY).problems.map((p) => `${p.field}:${p.kind}`);

describe("checkExpense", () => {
  it("builds the exact API body, money as a 2 dp string, optional fields left out", () => {
    expect(checkExpense(valid, TODAY)).toEqual({
      problems: [],
      input: { category: 2, amount: "12500.00", method: "cash", paid_on: TODAY, payee: "Mama Njeri Groceries", description: "2 bags of maize" },
    });
  });

  it("adds the reference and receipt link only when given, trimmed", () => {
    const { input } = checkExpense(
      { ...valid, method: "bank", reference: " TRX-77 ", receiptUrl: " https://res.cloudinary.com/a/r.jpg " },
      TODAY,
    );
    expect(input).toMatchObject({ reference: "TRX-77", receipt_url: "https://res.cloudinary.com/a/r.jpg" });
  });

  it("keeps the description's line breaks (Windows ones too) and trims only its ends", () => {
    const { input } = checkExpense({ ...valid, description: "\n Maize x2\r\nOil x1 \n" }, TODAY);
    expect(input?.description).toBe("Maize x2\nOil x1");
  });

  it("needs a category, an amount, a payee and a description", () => {
    expect(kinds({ category: "", amount: "", payee: "  ", description: "\n \n" })).toEqual([
      "category:required", "amount:required", "payee:required", "description:required",
    ]);
    expect(kinds({ category: "abc" })).toEqual(["category:required"]);
  });

  it("treats invisible characters as blank, as the server does", () => {
    expect(kinds({ payee: "​­" })).toEqual(["payee:required"]);
  });

  it("checks the amount exactly (no floats)", () => {
    expect(kinds({ amount: "0" })).toEqual(["amount:money"]);
    expect(kinds({ amount: "1.005" })).toEqual(["amount:money"]);
    expect(checkExpense({ ...valid, amount: "0.10" }, TODAY).input?.amount).toBe("0.10");
    expect(checkExpense({ ...valid, amount: "9,999,999,999.99" }, TODAY).input?.amount).toBe("9999999999.99");
    expect(kinds({ amount: "10000000000" })).toEqual(["amount:money"]);
  });

  it("applies the reference rule per method, like payments", () => {
    expect(kinds({ method: "cash", reference: "" })).toEqual([]);
    expect(kinds({ method: "mpesa", reference: "" })).toEqual(["reference:required"]);
    expect(kinds({ method: "bank", reference: " " })).toEqual(["reference:required"]);
    expect(kinds({ method: "cheque", reference: "" })).toEqual(["reference:required"]);
    expect(kinds({ method: "mpesa", reference: "SGK3H7Q2L" })).toEqual(["reference:mpesaFormat"]);
    expect(kinds({ method: "mpesa", reference: "sgk3 h7q2 lx" })).toEqual([]);
    expect(kinds({ method: "cheque", reference: "1".repeat(61) })).toEqual(["reference:tooLong"]);
    expect(kinds({ method: "cheque", reference: "1".repeat(60) })).toEqual([]);
  });

  it("refuses a missing date, a future date and a date before 2000", () => {
    expect(kinds({ paidOn: "" })).toEqual(["paid_on:required"]);
    expect(kinds({ paidOn: "2027-05-11" })).toEqual(["paid_on:future"]);
    expect(kinds({ paidOn: "1999-12-31" })).toEqual(["paid_on:tooEarly"]);
    expect(kinds({ paidOn: "2000-01-01" })).toEqual([]);
  });

  it("caps payee, description and receipt link at the server's lengths", () => {
    expect(kinds({ payee: "a".repeat(201) })).toEqual(["payee:tooLong"]);
    expect(kinds({ payee: "a".repeat(200) })).toEqual([]);
    expect(kinds({ description: "a".repeat(501) })).toEqual(["description:tooLong"]);
    expect(kinds({ receiptUrl: `https://res.cloudinary.com/${"a".repeat(480)}` })).toEqual(["receipt_url:tooLong"]);
  });

  it("refuses a receipt link that is not plain https", () => {
    expect(kinds({ receiptUrl: "http://res.cloudinary.com/r.jpg" })).toEqual(["receipt_url:format"]);
  });
});

describe("receiptUrlLooksValid", () => {
  it.each([
    ["https://res.cloudinary.com/agape/image/upload/r1.jpg", true],
    ["https://lh3.googleusercontent.com/pw/abc", true],
    ["HTTPS://res.cloudinary.com/r.jpg", true],
    ["http://res.cloudinary.com/r.jpg", false],
    ["res.cloudinary.com/r.jpg", false],
    ["javascript:alert(1)", false],
    ["https://", false],
    ["https://user:pw@res.cloudinary.com/r.jpg", false],
    ["https://evil.com\\@res.cloudinary.com/", false],
    ["https://res.cloudinary.com/a b.jpg", false],
    ["https://res.cloudinary.com/​r.jpg", false],
  ])("%s -> %s", (url, ok) => expect(receiptUrlLooksValid(url)).toBe(ok));
});

describe("expense list filters", () => {
  const read = (qs: string) => readExpenseFilters(new URLSearchParams(qs), TODAY);

  it("defaults to this month and everything", () => {
    expect(read("")).toEqual({ from: "2027-05-01", to: TODAY, category: null, method: "", status: "all", receipt: "all", payee: "" });
    expect(expenseFiltersQuery(read(""), TODAY)).toBe("");
  });

  it("reads every filter from the URL", () => {
    const f = read("from=2027-01-01&to=2027-03-31&category=3&method=mpesa&status=open&receipt=missing&payee=njeri");
    expect(f).toEqual({ from: "2027-01-01", to: "2027-03-31", category: 3, method: "mpesa", status: "open", receipt: "missing", payee: "njeri" });
    expect(isChaseView(f)).toBe(true);
  });

  it("falls back to the default for junk, one filter at a time", () => {
    expect(read("from=2027-02-30&to=soon&category=1e3&method=bitcoin&status=constructor&receipt=toString")).toEqual(read(""));
    expect(read("category=0").category).toBeNull();
    expect(read("category=-4").category).toBeNull();
    expect(read("category=12345678901").category).toBeNull();
    expect(read(`payee=${"x".repeat(150)}`).payee).toHaveLength(100);
  });

  it("writes only what differs from the default, and round-trips", () => {
    const f = { ...read(""), method: "bank" as const, receipt: "has" as const, category: 2 };
    const qs = expenseFiltersQuery(f, TODAY);
    expect(qs).toBe("?category=2&method=bank&receipt=has");
    expect(read(qs.slice(1))).toEqual(f);
  });

  it("maps to the API filters, the same object for the list and the summary", () => {
    expect(toApiFilters(read(""))).toEqual({ date_from: "2027-05-01", date_to: TODAY });
    expect(toApiFilters(read("category=3&method=cash&status=voided&receipt=has&payee=%20juma%20"))).toEqual({
      date_from: "2027-05-01", date_to: TODAY, category: 3, method: "cash", voided: true, has_receipt: true, payee: "juma",
    });
    expect(toApiFilters(read("status=open&receipt=missing"))).toMatchObject({ voided: false, has_receipt: false });
  });
});

describe("activeFilterCount", () => {
  const read = (qs: string) => readExpenseFilters(new URLSearchParams(qs), TODAY);
  it("counts each non-default filter, the date range once", () => {
    expect(activeFilterCount(read(""), TODAY)).toBe(0);
    expect(activeFilterCount(read("from=2027-04-01&to=2027-04-30"), TODAY)).toBe(1);
    expect(activeFilterCount(read("from=2027-04-01&category=2&method=cash&status=open&receipt=missing&payee=x"), TODAY)).toBe(6);
    expect(activeFilterCount(read("payee=%20%20"), TODAY)).toBe(0);
  });
});

describe("rememberListQuery / lastListHref", () => {
  it("round-trips the list's filters through sessionStorage", () => {
    rememberListQuery("?category=2&receipt=missing");
    expect(lastListHref(TODAY)).toBe("/portal/bursar/expenses?category=2&receipt=missing");
  });
  it("falls back to the plain list for nothing stored or junk", () => {
    window.sessionStorage.clear();
    expect(lastListHref(TODAY)).toBe("/portal/bursar/expenses");
    rememberListQuery("status=constructor&javascript:alert(1)");
    expect(lastListHref(TODAY)).toBe("/portal/bursar/expenses");
    window.sessionStorage.clear();
  });
});

describe("sortCategories", () => {
  it("puts active ones first, each group by name", () => {
    const list = [
      { name: "Uniforms", is_active: false }, { name: "Salaries", is_active: true },
      { name: "Food", is_active: true }, { name: "Books", is_active: false },
    ];
    expect(sortCategories(list).map((c) => c.name)).toEqual(["Food", "Salaries", "Books", "Uniforms"]);
  });
});

describe("descriptionPreview", () => {
  it("gives the first line and counts the rest", () => {
    expect(descriptionPreview("Maize x2\nOil x1\n\nSugar")).toEqual({ first: "Maize x2", more: 2 });
    expect(descriptionPreview("One line")).toEqual({ first: "One line", more: 0 });
    expect(descriptionPreview("")).toEqual({ first: "", more: 0 });
  });
});

describe("classifyRecordError for expenses", () => {
  const fields = ["category", "amount", "payee"] as const;
  it("routes field messages, the rest to the form line", () => {
    expect(classifyRecordError(new ApiError(400, { payee: ["Too long."], detail: "Check." }), fields, "voucher_number")).toEqual({
      kind: "fields", fields: { payee: "Too long." }, form: "Check.",
    });
  });
  it("reads the voided voucher's number from a 409", () => {
    expect(classifyRecordError(new ApiError(409, { voucher_number: "PV-2027-00003" }), fields, "voucher_number")).toEqual({
      kind: "keyVoided", number: "PV-2027-00003",
    });
  });
  it("treats no answer and server faults as unknown (keep the key)", () => {
    expect(classifyRecordError(new TypeError("Failed to fetch"), fields, "voucher_number").kind).toBe("unknown");
    expect(classifyRecordError(new ApiError(503, null), fields, "voucher_number").kind).toBe("unknown");
    expect(classifyRecordError(new ApiError(400, { idempotency_key: ["used"] }), fields, "voucher_number").kind).toBe("keyUsed");
  });
});
