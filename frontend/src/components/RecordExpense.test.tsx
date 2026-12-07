import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { schoolToday } from "@/lib/payments";
import { expectNoA11yViolations } from "@/test/axe";
import { CATEGORIES, expense, finance, FOOD, MAINTENANCE, resetFinanceMock, UNIFORMS } from "@/test/finance";
import { ExpenseForm } from "./ExpenseForm";
import { RecordExpense } from "./RecordExpense";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/expenses/new", useRouter: () => router }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

beforeEach(() => {
  resetFinanceMock();
  router.push.mockReset();
});
afterEach(() => vi.restoreAllMocks());

const setup = () => userEvent.setup({ delay: null });
const amount = () => screen.getByLabelText("Amount paid (KES)");
const payee = () => screen.getByLabelText("Paid to");
const description = () => screen.getByLabelText("What was it for?");
const receipt = () => screen.getByLabelText("Receipt photo link (optional)");
const date = () => screen.getByLabelText("Date paid");
const submit = () => screen.getByRole("button", { name: /^Record/ });

async function openForm() {
  render(<RecordExpense />);
  await screen.findByLabelText("Category");
}

/** Fills every required field with a valid cash expense. */
async function fillValid(user: ReturnType<typeof setup>, o: { amount?: string } = {}) {
  await user.selectOptions(screen.getByLabelText("Category"), String(FOOD.id));
  await user.type(amount(), o.amount ?? "12,500");
  await user.type(payee(), "Mama Njeri Groceries");
  await user.type(description(), "2 bags of maize");
}

describe("RecordExpense", () => {
  it("offers only active categories, with a link to manage them", async () => {
    await openForm();
    expect(finance.expenseCategories).toHaveBeenCalledWith();
    const options = Array.from((screen.getByLabelText("Category") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toEqual(["Choose a category", "Food", "Maintenance", "Salaries"]);
    expect(options).not.toContain(UNIFORMS.name);
    expect(screen.getByRole("link", { name: "Add or rename categories" })).toHaveAttribute("href", "/portal/bursar/expenses/categories");
  });

  it("says how to add a category when there is no active one", async () => {
    finance.expenseCategories.mockResolvedValue([]);
    render(<RecordExpense />);
    expect(await screen.findByText(/no active categories yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a category" })).toHaveAttribute("href", "/portal/bursar/expenses/categories");
    expect(screen.queryByLabelText("Amount paid (KES)")).not.toBeInTheDocument();
  });

  it("records a cash expense with the exact body, today's school date and one key, then opens the voucher", async () => {
    const user = setup();
    finance.recordExpense.mockResolvedValue(expense({ id: 77 }));
    await openForm();
    expect(date()).toHaveValue(schoolToday());
    expect(date()).toHaveAttribute("max", schoolToday());
    expect(date()).toHaveAttribute("min", "2000-01-01");
    await fillValid(user);
    // A second line in the description is kept, not flattened.
    await user.type(description(), "{Enter}1 tin of cooking oil");
    expect(submit()).toHaveTextContent("Record KES 12,500.00");
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/77"));
    expect(finance.recordExpense).toHaveBeenCalledTimes(1);
    const [body, key] = finance.recordExpense.mock.calls[0];
    expect(body).toEqual({
      category: FOOD.id, amount: "12500.00", method: "cash", paid_on: schoolToday(),
      payee: "Mama Njeri Groceries", description: "2 bags of maize\n1 tin of cooking oil",
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("shows the amount in words as it is typed, from exact cents", async () => {
    const user = setup();
    await openForm();
    await user.type(amount(), "1,200.50");
    expect(screen.getByTestId("expense-words")).toHaveTextContent("Kenya Shillings One Thousand Two Hundred and Fifty Cents Only");
    expect(amount()).toHaveAccessibleDescription(/One Thousand Two Hundred/);
    await user.clear(amount());
    await user.type(amount(), "0.1");
    expect(screen.getByTestId("expense-words")).toHaveTextContent("Kenya Shillings Zero and Ten Cents Only");
  });

  it("checks every required field before sending, focuses the first, and counts the problems", async () => {
    const user = setup();
    await openForm();
    await user.click(submit());
    expect(screen.getByLabelText("Category")).toHaveAccessibleDescription(/Choose a category\./);
    expect(screen.getByLabelText("Category")).toHaveFocus();
    expect(amount()).toHaveAccessibleDescription("Type the amount paid.");
    expect(payee()).toHaveAccessibleDescription(/Type who was paid\./);
    expect(description()).toHaveAccessibleDescription(/Say what the money was for\./);
    expect(screen.getByRole("alert")).toHaveTextContent("Please fix 4 problems before recording.");
    expect(finance.recordExpense).not.toHaveBeenCalled();
  });

  it("checks the amount", async () => {
    const user = setup();
    await openForm();
    await fillValid(user, { amount: "12.345" });
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription("Use at most 2 decimal places (cents).");
    expect(amount()).toHaveFocus();
    await user.clear(amount());
    await user.type(amount(), "0");
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription("The amount must be more than 0.");
    await user.clear(amount());
    await user.type(amount(), "12345678901");
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription(/too large/);
    expect(finance.recordExpense).not.toHaveBeenCalled();
  });

  it("asks for the right reference for each method, before sending", async () => {
    const user = setup();
    finance.recordExpense.mockResolvedValue(expense());
    await openForm();
    await fillValid(user);
    expect(screen.getByLabelText("Reference (optional)")).not.toBeRequired();
    await user.click(screen.getByRole("radio", { name: /M-Pesa/ }));
    const code = screen.getByLabelText("M-Pesa code");
    expect(code).toBeRequired();
    await user.click(submit());
    expect(code).toHaveAccessibleDescription(/Type the M-Pesa code from the message\./);
    expect(code).toHaveFocus();
    await user.type(code, "SGK3H7Q2L");
    await user.click(submit());
    expect(code).toHaveAccessibleDescription(/An M-Pesa code is 10 letters and digits/);
    await user.clear(code);
    await user.click(screen.getByRole("radio", { name: /Bank/ }));
    await user.click(submit());
    expect(screen.getByLabelText("Bank reference")).toHaveAccessibleDescription(/Type the bank reference\./);
    await user.click(screen.getByRole("radio", { name: /Cheque/ }));
    await user.click(submit());
    expect(screen.getByLabelText("Cheque number")).toHaveAccessibleDescription(/Type the cheque number\./);
    expect(finance.recordExpense).not.toHaveBeenCalled();
    // A valid code, with the spaces a phone keyboard adds, is sent as typed (the server tidies it).
    await user.click(screen.getByRole("radio", { name: /M-Pesa/ }));
    await user.clear(screen.getByLabelText("M-Pesa code"));
    await user.type(screen.getByLabelText("M-Pesa code"), "sgk3 h7q2 lx");
    await user.click(submit());
    await waitFor(() => expect(finance.recordExpense).toHaveBeenCalledTimes(1));
    expect(finance.recordExpense.mock.calls[0][0]).toMatchObject({ method: "mpesa", reference: "sgk3 h7q2 lx" });
  });

  it("refuses a future date and a date before 2000", async () => {
    const user = setup();
    await openForm();
    await fillValid(user);
    await user.clear(date());
    await user.type(date(), "2999-01-01");
    await user.click(submit());
    expect(date()).toHaveAccessibleDescription(/can't be in the future/);
    await user.clear(date());
    await user.type(date(), "1999-12-31");
    await user.click(submit());
    expect(date()).toHaveAccessibleDescription(/can't be before 1 January 2000/);
    expect(finance.recordExpense).not.toHaveBeenCalled();
  });

  it("accepts an optional https receipt link and refuses anything else before sending", async () => {
    const user = setup();
    finance.recordExpense.mockResolvedValue(expense());
    await openForm();
    await fillValid(user);
    expect(receipt()).toHaveAccessibleDescription(/Cloudinary or a Google Photos shared album/);
    for (const bad of ["http://res.cloudinary.com/x.jpg", "res.cloudinary.com/x.jpg", "https://user@res.cloudinary.com/x.jpg"]) {
      await user.clear(receipt());
      await user.type(receipt(), bad);
      await user.click(submit());
      expect(receipt()).toHaveAccessibleDescription(/starting with https:\/\//);
    }
    expect(finance.recordExpense).not.toHaveBeenCalled();
    await user.clear(receipt());
    await user.type(receipt(), "https://res.cloudinary.com/agape/image/upload/r1.jpg");
    await user.click(submit());
    await waitFor(() => expect(finance.recordExpense).toHaveBeenCalledTimes(1));
    expect(finance.recordExpense.mock.calls[0][0].receipt_url).toBe("https://res.cloudinary.com/agape/image/upload/r1.jpg");
  });

  it("puts the server's messages under their own fields (receipt host, category, payee)", async () => {
    const user = setup();
    finance.recordExpense.mockRejectedValue(
      new ApiError(400, {
        receipt_url: ["Use a link from an approved photo host (res.cloudinary.com, lh3.googleusercontent.com)."],
        category: ["Choose an active category."],
        detail: "Check the form.",
      }),
    );
    await openForm();
    await fillValid(user);
    await user.type(receipt(), "https://example.com/r.jpg");
    await user.click(submit());
    await waitFor(() => expect(receipt()).toHaveAccessibleDescription(expect.stringContaining("approved photo host")));
    expect(receipt()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Category")).toHaveAccessibleDescription(expect.stringContaining("Choose an active category."));
    expect(screen.getByRole("alert")).toHaveTextContent("Check the form.");
    await waitFor(() => expect(screen.getByLabelText("Category")).toHaveFocus());
    expect(router.push).not.toHaveBeenCalled();
    // Editing the field clears its message.
    await user.type(receipt(), "x");
    expect(receipt()).not.toHaveAttribute("aria-invalid");
  });

  it("retries with the same key after a lost answer, so one bill is never two vouchers", async () => {
    const user = setup();
    finance.recordExpense.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(expense({ id: 12 }));
    await openForm();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText(/couldn't confirm the expense was saved/)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/12"));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("keeps the key after a server fault too (it may have been saved)", async () => {
    const user = setup();
    finance.recordExpense.mockRejectedValueOnce(new ApiError(502, null)).mockResolvedValueOnce(expense({ id: 15 }));
    await openForm();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText(/couldn't confirm the expense was saved/)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/15"));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys[1]).toBe(keys[0]);
  });

  it("ignores a double click: one request, one voucher", async () => {
    let finish!: (e: unknown) => void;
    finance.recordExpense.mockImplementation(() => new Promise((r) => (finish = r)));
    const user = setup();
    await openForm();
    await fillValid(user);
    const form = submit().closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form); // the second press lands before React re-renders
    expect(finance.recordExpense).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Recording…" })).toBeDisabled();
    finish(expense());
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it("issues a fresh key when this form's earlier voucher was voided since (409)", async () => {
    const user = setup();
    finance.recordExpense
      .mockRejectedValueOnce(new ApiError(409, { idempotency_key: ["voided"], voucher_number: "PV-2027-00011" }))
      .mockResolvedValueOnce(expense({ id: 13 }));
    await openForm();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText(/earlier voucher PV-2027-00011 has since been voided/)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/13"));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("when the key already made a voucher with other details, asks before recording again", async () => {
    const user = setup();
    finance.recordExpense
      .mockRejectedValueOnce(new ApiError(400, { idempotency_key: ["already used for voucher PV-2027-00010 with a different amount"] }))
      .mockResolvedValueOnce(expense({ id: 14 }));
    await openForm();
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText(/already saved, with different details/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check today's expenses" })).toHaveAttribute("href", `/portal/bursar/expenses?from=${schoolToday()}`);
    await user.click(screen.getByRole("button", { name: /different expense: record it/ }));
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/14"));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("keeps the key when the server refuses a field (nothing was saved)", async () => {
    const user = setup();
    finance.recordExpense
      .mockRejectedValueOnce(new ApiError(400, { payee: ["Ensure this field has no more than 200 characters."] }))
      .mockResolvedValueOnce(expense({ id: 16 }));
    await openForm();
    await fillValid(user);
    await user.click(submit());
    await waitFor(() => expect(payee()).toHaveAccessibleDescription(expect.stringContaining("no more than 200")));
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/expenses/16"));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys[1]).toBe(keys[0]);
  });

  it("renews the key after a success, so the next expense from the same form is a new voucher", async () => {
    const user = setup();
    const onRecorded = vi.fn();
    finance.recordExpense.mockResolvedValueOnce(expense({ id: 20 })).mockResolvedValueOnce(expense({ id: 21 }));
    render(<ExpenseForm categories={CATEGORIES} onRecorded={onRecorded} />);
    await fillValid(user);
    await user.click(submit());
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1));
    await user.selectOptions(screen.getByLabelText("Category"), String(MAINTENANCE.id));
    await user.click(submit());
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(2));
    const keys = finance.recordExpense.mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("has no accessibility violations, also with errors showing", async () => {
    const user = setup();
    await openForm();
    await expectNoA11yViolations(document.body);
    await user.click(submit());
    await expectNoA11yViolations(document.body);
  });
});
