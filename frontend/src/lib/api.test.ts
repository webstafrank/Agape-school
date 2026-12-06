import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_BASE_URL,
  ApiError,
  PHONE_PATTERN,
  changePassword,
  financeApi,
  getGallery,
  getHealth,
  getMe,
  getPost,
  getPosts,
  isLoggedIn,
  login,
  logout,
  tokenStore,
} from "./api";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn<typeof fetch>();

function authHeader(call: number) {
  const init = fetchMock.mock.calls[call][1] as RequestInit;
  return (init.headers as Record<string, string>).Authorization;
}

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("changePassword swaps in the fresh tokens so this session stays signed in", async () => {
    tokenStore.set({ access: "old-a", refresh: "old-r" });
    fetchMock.mockResolvedValueOnce(json(200, { detail: "Password changed.", access: "new-a", refresh: "new-r" }));
    await expect(changePassword({ current_password: "x", new_password: "y" })).resolves.toEqual({ detail: "Password changed." });
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/api/auth/password/`);
    expect(authHeader(0)).toBe("Bearer old-a");
    expect(tokenStore.get()).toEqual({ access: "new-a", refresh: "new-r" });
  });

  it("a failed password change keeps the current tokens", async () => {
    tokenStore.set({ access: "old-a", refresh: "old-r" });
    fetchMock.mockResolvedValueOnce(json(400, { current_password: ["That isn't your current password."] }));
    await expect(changePassword({ current_password: "x", new_password: "y" })).rejects.toBeInstanceOf(ApiError);
    expect(tokenStore.get()).toEqual({ access: "old-a", refresh: "old-r" });
  });

  it.each([
    ["0712 345 678", true], ["+254 712 345 678", true], ["0712345678", true],
    ["+ 712 345 678", false], ["0712 345 678 ", false], ["12", false], ["call me", false], ["0712-345-678", false],
  ])("PHONE_PATTERN matches the server rule: %j -> %s", (phone, ok) => {
    expect(new RegExp(`^(?:${PHONE_PATTERN})$`).test(phone)).toBe(ok);
  });

  it("login stores tokens and returns the role", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { access: "a1", refresh: "r1", role: "student" }));

    await expect(login("pupil", "pw")).resolves.toBe("student");

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/auth/token/`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ username: "pupil", password: "pw" }) }),
    );
    expect(authHeader(0)).toBeUndefined();
    expect(tokenStore.get()).toEqual({ access: "a1", refresh: "r1" });
    expect(isLoggedIn()).toBe(true);

    logout();
    expect(isLoggedIn()).toBe(false);
  });

  it("does not send a token to public endpoints", async () => {
    tokenStore.set({ access: "a1", refresh: "r1" });
    fetchMock.mockResolvedValueOnce(json(200, { status: "ok" }));

    await expect(getHealth()).resolves.toEqual({ status: "ok" });
    expect(authHeader(0)).toBeUndefined();
  });

  it("attaches the bearer token to authenticated requests", async () => {
    tokenStore.set({ access: "a1", refresh: "r1" });
    fetchMock.mockResolvedValueOnce(json(200, { id: 1, username: "pupil", email: "", role: "student" }));

    await getMe();
    expect(authHeader(0)).toBe("Bearer a1");
  });

  it("refreshes an expired access token once and retries", async () => {
    tokenStore.set({ access: "old", refresh: "r1" });
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: "Token is invalid or expired" }))
      .mockResolvedValueOnce(json(200, { access: "new" }))
      .mockResolvedValueOnce(json(200, { id: 1, username: "pupil", email: "", role: "student" }));

    await expect(getMe()).resolves.toMatchObject({ username: "pupil" });

    expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/api/auth/token/refresh/`);
    expect(authHeader(2)).toBe("Bearer new");
    expect(tokenStore.get()).toEqual({ access: "new", refresh: "r1" });
  });

  it("clears tokens and throws when the refresh token is rejected", async () => {
    tokenStore.set({ access: "old", refresh: "expired" });
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: "expired" }))
      .mockResolvedValueOnce(json(401, { detail: "Token is invalid or expired" }));

    const err = await getMe().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect(tokenStore.get()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("surfaces backend error bodies on failure", async () => {
    fetchMock.mockResolvedValueOnce(json(401, { detail: "No active account found" }));

    const err = (await login("pupil", "wrong").catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(401);
    expect(err.data).toEqual({ detail: "No active account found" });
    expect(tokenStore.get()).toBeNull();
  });

  it("fetches public posts without a token and with ISR caching", async () => {
    tokenStore.set({ access: "a1", refresh: "r1" });
    fetchMock.mockResolvedValueOnce(json(200, []));

    await expect(getPosts("event")).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/news/?kind=event`,
      expect.objectContaining({ next: { revalidate: 60 } }),
    );
    expect(authHeader(0)).toBeUndefined();
  });

  it("getPost returns null for a missing post but rethrows other errors", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: "Not found." }));
    await expect(getPost("nope")).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(json(500, {}));
    await expect(getPost("boom")).rejects.toBeInstanceOf(ApiError);
  });

  it("asks the gallery API for one kind only when given (home slider fetches photos only)", async () => {
    fetchMock.mockImplementation(async () => json(200, []));
    await getGallery("photo");
    await getGallery();
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/api/gallery/?kind=photo`);
    expect(fetchMock.mock.calls[1][0]).toBe(`${API_BASE_URL}/api/gallery/`);
    expect(authHeader(0)).toBeUndefined();
  });
});

describe("financeApi: payments, receipts, statements", () => {
  const init = (call: number) => fetchMock.mock.calls[call][1] as RequestInit;
  const headers = (call: number) => init(call).headers as Record<string, string>;

  beforeEach(() => tokenStore.set({ access: "a", refresh: "r" }));

  it("calls every new endpoint at the right URL and method", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await financeApi.payments({ student: 7, method: "mpesa", voided: false, date_from: "2027-01-01", date_to: "2027-01-31" });
    await financeApi.payments();
    await financeApi.payment(3);
    await financeApi.voidPayment(3, "Wrong student");
    await financeApi.statement(7);
    await financeApi.myStatement();
    await financeApi.myReceipts();
    await financeApi.myReceipt(3);
    const calls = fetchMock.mock.calls.map(([url, req]) => `${(req as RequestInit).method} ${String(url).replace(API_BASE_URL, "")}`);
    expect(calls).toEqual([
      "GET /api/finance/payments/?student=7&method=mpesa&voided=false&date_from=2027-01-01&date_to=2027-01-31",
      "GET /api/finance/payments/",
      "GET /api/finance/payments/3/",
      "POST /api/finance/payments/3/void/",
      "GET /api/finance/students/7/statement/",
      "GET /api/finance/me/statement/",
      "GET /api/finance/me/receipts/",
      "GET /api/finance/me/receipts/3/",
    ]);
    expect(init(3).body).toBe(JSON.stringify({ reason: "Wrong student" }));
  });

  it("recordPayment sends the Idempotency-Key header when given, and nothing extra otherwise", async () => {
    fetchMock.mockImplementation(async () => json(201, { receipt_number: "RCT-2027-00001" }));
    const data = { student: 7, amount: "5000.00", method: "mpesa" as const, reference: "QGH7XK2L9P", transaction_total: "8000.00" };
    await financeApi.recordPayment(data, "form-123");
    await financeApi.recordPayment(data);
    expect(init(0).method).toBe("POST");
    expect(init(0).body).toBe(JSON.stringify(data));
    expect(headers(0)["Idempotency-Key"]).toBe("form-123");
    expect(headers(0).Authorization).toBe("Bearer a");
    expect(headers(1)).not.toHaveProperty("Idempotency-Key");
  });

  it("calls every expense and category endpoint at the right URL and method", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await financeApi.expenses({
      category: 2, method: "bank", voided: false, has_receipt: false, date_from: "2027-01-01", date_to: "2027-01-31", payee: "juma",
    });
    await financeApi.expenses();
    await financeApi.expenseSummary({ has_receipt: true, voided: true });
    await financeApi.expenseSummary();
    await financeApi.expense(9);
    await financeApi.voidExpense(9, "Supplier refunded");
    await financeApi.expenseCategories();
    await financeApi.expenseCategories(true);
    await financeApi.createExpenseCategory({ name: "Fuel" });
    await financeApi.updateExpenseCategory(4, { is_active: false });
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 204 }));
    await financeApi.deleteExpenseCategory(4);
    const calls = fetchMock.mock.calls.map(([url, req]) => `${(req as RequestInit).method} ${String(url).replace(API_BASE_URL, "")}`);
    expect(calls).toEqual([
      "GET /api/finance/expenses/?category=2&method=bank&voided=false&has_receipt=false&date_from=2027-01-01&date_to=2027-01-31&payee=juma",
      "GET /api/finance/expenses/",
      "GET /api/finance/expenses/summary/?has_receipt=true&voided=true",
      "GET /api/finance/expenses/summary/",
      "GET /api/finance/expenses/9/",
      "POST /api/finance/expenses/9/void/",
      "GET /api/finance/expense-categories/",
      "GET /api/finance/expense-categories/?include_inactive=true",
      "POST /api/finance/expense-categories/",
      "PATCH /api/finance/expense-categories/4/",
      "DELETE /api/finance/expense-categories/4/",
    ]);
    expect(init(5).body).toBe(JSON.stringify({ reason: "Supplier refunded" }));
    expect(init(8).body).toBe(JSON.stringify({ name: "Fuel" }));
    expect(init(9).body).toBe(JSON.stringify({ is_active: false }));
  });

  it("recordExpense sends the Idempotency-Key header when given, and nothing extra otherwise", async () => {
    fetchMock.mockImplementation(async () => json(201, { voucher_number: "PV-2027-00001" }));
    const data = {
      category: 2, amount: "4500.50", method: "mpesa" as const, reference: "QGH7XK2L9P", payee: "Juma Hardware",
      description: "Padlocks", receipt_url: "https://res.cloudinary.com/agape/r.jpg",
    };
    await expect(financeApi.recordExpense(data, "exp-form-1")).resolves.toEqual({ voucher_number: "PV-2027-00001" });
    await financeApi.recordExpense(data);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/api/finance/expenses/`);
    expect(init(0).method).toBe("POST");
    expect(init(0).body).toBe(JSON.stringify(data));
    expect(headers(0)["Idempotency-Key"]).toBe("exp-form-1");
    expect(headers(0).Authorization).toBe("Bearer a");
    expect(headers(1)).not.toHaveProperty("Idempotency-Key");
  });

  it("a refused category delete or replayed voucher key comes back as an ApiError with the server's words", async () => {
    fetchMock.mockResolvedValueOnce(json(400, { category: ['"Food" is used by 3 expenses (void ones count too), so it cannot be deleted.'] }));
    const del = await financeApi.deleteExpenseCategory(1).catch((e: unknown) => e);
    expect(del).toBeInstanceOf(ApiError);
    expect((del as ApiError).status).toBe(400);
    expect((del as ApiError).data).toEqual({ category: ['"Food" is used by 3 expenses (void ones count too), so it cannot be deleted.'] });

    fetchMock.mockResolvedValueOnce(json(409, { idempotency_key: ["voided"], voucher_number: "PV-2027-00001" }));
    const replay = await financeApi
      .recordExpense({ category: 1, amount: "1.00", method: "cash", payee: "P", description: "D" }, "k")
      .catch((e: unknown) => e);
    expect((replay as ApiError).status).toBe(409);
    expect((replay as ApiError).data).toEqual({ idempotency_key: ["voided"], voucher_number: "PV-2027-00001" });
  });

  it("a duplicate reference comes back as an ApiError carrying the field message", async () => {
    fetchMock.mockResolvedValueOnce(json(400, { reference: ["M-Pesa code QGH7XK2L9P is already on receipt RCT-2027-00001"] }));
    const err = await financeApi
      .recordPayment({ student: 7, amount: "1.00", method: "mpesa", reference: "QGH7XK2L9P" })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).data).toEqual({ reference: ["M-Pesa code QGH7XK2L9P is already on receipt RCT-2027-00001"] });
  });
});

describe("financeApi: reports", () => {
  const url = (call: number) => fetchMock.mock.calls[call][0] as string;
  const headers = (call: number) => (fetchMock.mock.calls[call][1] as RequestInit).headers as Record<string, string>;

  beforeEach(() => tokenStore.set({ access: "a", refresh: "r" }));

  it("asks for the reports with their filters", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await financeApi.cashbook({ period: "week", date: "2027-02-14" });
    await financeApi.cashbook();
    await financeApi.balances({ term: 2, grade: "grade-4", status: "arrears", q: "ben", sort: "name" });
    expect(url(0)).toBe(`${API_BASE_URL}/api/finance/reports/cashbook/?period=week&date=2027-02-14`);
    expect(url(1)).toBe(`${API_BASE_URL}/api/finance/reports/cashbook/`);
    expect(url(2)).toBe(`${API_BASE_URL}/api/finance/reports/balances/?term=2&grade=grade-4&status=arrears&q=ben&sort=name`);
    expect(headers(0).Accept).toBe("application/json");
  });

  it("downloads a CSV with the token, an Accept the server honours, and the server's file name", async () => {
    fetchMock.mockResolvedValue(new Response("﻿Money in,9000.25\r\n", {
      status: 200, headers: { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="payments-expenses-month-2027-02-01.csv"' },
    }));
    const file = await financeApi.cashbookCsv({ period: "month", date: "2027-02-01" });
    expect(url(0)).toBe(`${API_BASE_URL}/api/finance/reports/cashbook/?period=month&date=2027-02-01&format=csv`);
    // DRF answers format=csv with 406 if Accept lists only JSON (backend test_csv_works_with_the_accept_header_the_portal_sends).
    expect(headers(0).Accept).toBe("text/csv, application/json");
    expect(headers(0).Authorization).toBe("Bearer a");
    expect(file.filename).toBe("payments-expenses-month-2027-02-01.csv");
    expect(await file.blob.text()).toContain("Money in,9000.25");
  });

  it("falls back to a default file name, refreshes an expired token, and throws the API's JSON error", async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: "expired" }))
      .mockResolvedValueOnce(json(200, { access: "a2" }))
      .mockResolvedValueOnce(new Response("x", { status: 200, headers: { "Content-Type": "text/csv" } }));
    const file = await financeApi.balancesCsv({ term: 2, status: "owing" });
    expect(file.filename).toBe("balances-arrears.csv");
    expect(headers(2).Authorization).toBe("Bearer a2");
    expect(url(2)).toBe(`${API_BASE_URL}/api/finance/reports/balances/?term=2&status=owing&format=csv`);

    fetchMock.mockResolvedValueOnce(json(400, { period: ["Unknown period"] }));
    const err = await financeApi.cashbookCsv({ period: "day", date: "1999-01-01" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).data).toEqual({ period: ["Unknown period"] });
  });
});
