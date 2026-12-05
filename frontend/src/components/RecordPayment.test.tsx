import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { schoolToday } from "@/lib/payments";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, payment, resetFinanceMock, statement, student, TERM_1, TERM_2 } from "@/test/finance";
import { RecordPayment } from "./RecordPayment";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/payments/new", useRouter: () => router }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const AMY = { ...student(31, "Amy Kamau", { id: 5, name: "Grade 4 Blue", grade: "grade-4" }), username: "ADM-31" };
const BEN = student(32, "Ben Otieno", null);

beforeEach(() => {
  resetFinanceMock();
  router.push.mockReset();
  finance.students.mockResolvedValue([AMY]);
  // Owes 23,000: 8,000 left from Term 1 and 15,000 for Term 2.
  finance.statement.mockResolvedValue(
    statement({ billed: "46000.00", paid: "23000.00", balance: "23000.00" }, [[TERM_1, "8000.00"], [TERM_2, "15000.00"]]),
  );
});
afterEach(() => vi.restoreAllMocks());

const setup = () => userEvent.setup({ delay: null });

async function pickAmy(user: ReturnType<typeof setup>) {
  render(<RecordPayment />);
  await user.type(screen.getByLabelText("Find the student"), "Amy Kamau");
  await user.click(await screen.findByRole("button", { name: /^Record a payment for Amy Kamau,/ }));
  await screen.findByRole("heading", { name: "Amy Kamau" });
}

const amount = () => screen.getByLabelText("Amount received (KES)");
const submit = () => screen.getByRole("button", { name: /^Record/ });

describe("finding the student", () => {
  it("searches once by full name after typing stops and announces the result count", async () => {
    const user = setup();
    finance.students.mockResolvedValue([AMY, BEN]);
    render(<RecordPayment />);
    const box = screen.getByLabelText("Find the student");
    await user.type(box, "A");
    expect(screen.getByRole("status")).toHaveTextContent("Type at least 2 letters.");
    await user.type(box, "my Kamau");
    expect(await screen.findByText("2 students found.")).toBeInTheDocument();
    // Debounced: one request for the whole name, not one per key.
    expect(finance.students).toHaveBeenCalledTimes(1);
    expect(finance.students).toHaveBeenCalledWith({ q: "Amy Kamau" });
    const amy = screen.getByRole("button", { name: /^Record a payment for Amy Kamau,/ });
    expect(amy).toHaveTextContent("ADM-31");
    expect(amy).toHaveTextContent("Grade 4 Blue");
    expect(screen.getByRole("button", { name: /^Record a payment for Ben Otieno,/ })).toHaveTextContent("No class");
  });

  it("reads out the admission no. and class, so two pupils with one name can be told apart by ear", async () => {
    const user = setup();
    const twin = { ...student(40, "Amy Kamau", { id: 6, name: "PP2 Red", grade: "pp2" }), username: "ADM-40" };
    finance.students.mockResolvedValue([AMY, twin]);
    render(<RecordPayment />);
    await user.type(screen.getByLabelText("Find the student"), "Amy Kamau");
    expect(await screen.findByRole("button", { name: "Record a payment for Amy Kamau, ADM-31, Grade 4 Blue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record a payment for Amy Kamau, ADM-40, PP2 Red" })).toBeInTheDocument();
  });

  it("hides the old results the moment the words change, so a stale row can't be picked", async () => {
    const user = setup();
    finance.students.mockResolvedValueOnce([AMY]).mockResolvedValueOnce([BEN]);
    render(<RecordPayment />);
    const box = screen.getByLabelText("Find the student");
    await user.type(box, "Amy");
    await screen.findByRole("button", { name: /^Record a payment for Amy Kamau,/ });
    await user.clear(box);
    await user.type(box, "Ben");
    // Before the new search has even started, Amy's row is gone.
    expect(screen.queryByRole("button", { name: /Amy Kamau/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Searching…");
    expect(await screen.findByRole("button", { name: /^Record a payment for Ben Otieno,/ })).toBeInTheDocument();
  });

  it("drops an answer that arrives after a newer search", async () => {
    const user = setup();
    let slow!: (v: unknown) => void;
    finance.students
      .mockImplementationOnce(() => new Promise((r) => (slow = r)))
      .mockResolvedValueOnce([BEN]);
    render(<RecordPayment />);
    const box = screen.getByLabelText("Find the student");
    await user.type(box, "Am");
    await waitFor(() => expect(finance.students).toHaveBeenCalledTimes(1));
    await user.clear(box);
    await user.type(box, "Ben");
    expect(await screen.findByRole("button", { name: /^Record a payment for Ben Otieno,/ })).toBeInTheDocument();
    slow([AMY]); // the old answer finally lands
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("button", { name: /Amy Kamau/ })).not.toBeInTheDocument();
  });

  it("says so when the search fails", async () => {
    const user = setup();
    finance.students.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<RecordPayment />);
    await user.type(screen.getByLabelText("Find the student"), "Amy");
    expect(await screen.findByRole("alert")).toHaveTextContent("The student search didn't work.");
  });
});

describe("the account before the amount", () => {
  it("shows what is owed and which terms owe it, oldest first", async () => {
    const user = setup();
    await pickAmy(user);
    expect(finance.statement).toHaveBeenCalledWith(31);
    expect(await screen.findByTestId("account-balance")).toHaveTextContent("KES 23,000.00");
    expect(screen.getByText("Owes")).toBeInTheDocument();
    const owing = screen.getByRole("heading", { name: "Still owing, oldest first" }).parentElement!;
    expect(within(owing).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Term 1 2027KES 8,000.00",
      "Term 2 2027KES 15,000.00",
    ]);
  });

  it("shows credit the school already holds", async () => {
    const user = setup();
    finance.statement.mockResolvedValue(statement({ billed: "1000.00", paid: "1500.00", balance: "-500.00", credit: "500.00" }));
    await pickAmy(user);
    expect(await screen.findByText("In credit")).toBeInTheDocument();
    expect(screen.getByTestId("account-balance")).toHaveTextContent("KES 500.00");
    expect(screen.getByText(/holds KES 500.00 for this student/)).toBeInTheDocument();
  });

  it("still lets the payment be recorded when the account can't load", async () => {
    const user = setup();
    finance.statement.mockRejectedValue(new TypeError("Failed to fetch"));
    finance.recordPayment.mockResolvedValue(payment());
    await pickAmy(user);
    expect(await screen.findByText(/couldn't load this student's account/)).toBeInTheDocument();
    await user.type(amount(), "100");
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/payments/4"));
  });

  it("goes back to the search with Change student", async () => {
    const user = setup();
    await pickAmy(user);
    await user.click(screen.getByRole("button", { name: "Change student" }));
    expect(screen.getByLabelText("Find the student")).toBeInTheDocument();
  });
});

describe("the payment form", () => {
  it("records a cash payment with the exact body, today's school date and one key, then opens the receipt", async () => {
    const user = setup();
    finance.recordPayment.mockResolvedValue(payment({ id: 9 }));
    await pickAmy(user);
    expect(screen.getByLabelText("Date paid")).toHaveValue(schoolToday());
    expect(screen.getByLabelText("Date paid")).toHaveAttribute("max", schoolToday());
    await user.type(amount(), "KES 18,500");
    expect(submit()).toHaveTextContent("Record KES 18,500.00");
    await user.type(screen.getByLabelText("Note (optional)"), "Paid by aunt");
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/payments/9"));
    expect(finance.recordPayment).toHaveBeenCalledTimes(1);
    const [body, key] = finance.recordPayment.mock.calls[0];
    expect(body).toEqual({ student: 31, amount: "18500.00", method: "cash", paid_on: schoolToday(), note: "Paid by aunt" });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("previews how much of the amount becomes credit, without blocking", async () => {
    const user = setup();
    await pickAmy(user);
    await screen.findByTestId("account-balance");
    await user.type(amount(), "5000");
    expect(screen.getByText(/Pays KES 5,000.00 of what is owed./)).toBeInTheDocument();
    expect(screen.queryByText(/kept as credit/)).not.toBeInTheDocument();
    await user.clear(amount());
    await user.type(amount(), "25,000");
    expect(screen.getByText(/Pays KES 23,000.00 of what is owed./)).toBeInTheDocument();
    expect(screen.getByText("KES 2,000.00 more than is owed will be kept as credit for the next invoice.")).toBeInTheDocument();
    expect(amount()).toHaveAccessibleDescription(/KES 2,000.00 more than is owed/);
    expect(submit()).toBeEnabled();
  });

  it("says all of it is credit when nothing is owed", async () => {
    const user = setup();
    finance.statement.mockResolvedValue(statement());
    await pickAmy(user);
    await screen.findByTestId("account-balance");
    await user.type(amount(), "3000");
    expect(screen.getByText(/Nothing is owed right now, so all KES 3,000.00 will be kept as credit/)).toBeInTheDocument();
  });

  it("checks the amount before sending and focuses it", async () => {
    const user = setup();
    await pickAmy(user);
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription("Type the amount received.");
    expect(amount()).toHaveFocus();
    await user.type(amount(), "12.345");
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription("Use at most 2 decimal places (cents).");
    await user.clear(amount());
    await user.type(amount(), "0");
    await user.click(submit());
    expect(amount()).toHaveAccessibleDescription("The amount must be more than 0.");
    expect(finance.recordPayment).not.toHaveBeenCalled();
  });

  it("asks for the right reference for each method", async () => {
    const user = setup();
    await pickAmy(user);
    expect(screen.getByLabelText("Reference (optional)")).not.toBeRequired();
    await user.click(screen.getByRole("radio", { name: /M-Pesa/ }));
    const code = screen.getByLabelText("M-Pesa code");
    expect(code).toBeRequired();
    expect(code).toHaveAccessibleDescription(/10 letters and digits/);
    await user.type(amount(), "1000");
    await user.click(submit());
    expect(code).toHaveAccessibleDescription(/Type the M-Pesa code from the message./);
    expect(code).toHaveFocus();
    await user.type(code, "SGK3H7Q2L");
    await user.click(submit());
    expect(code).toHaveAccessibleDescription(/An M-Pesa code is 10 letters and digits/);
    await user.click(screen.getByRole("radio", { name: /Bank/ }));
    expect(screen.getByLabelText("Bank reference")).toBeRequired();
    await user.click(screen.getByRole("radio", { name: /Cheque/ }));
    expect(screen.getByLabelText("Cheque number")).toBeRequired();
    expect(finance.recordPayment).not.toHaveBeenCalled();
  });

  it("offers the sibling split only for M-Pesa and bank, and sends the total only when ticked", async () => {
    const user = setup();
    finance.recordPayment.mockResolvedValue(payment());
    await pickAmy(user);
    expect(screen.queryByLabelText(/covers more than one child/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Cheque/ }));
    expect(screen.queryByLabelText(/covers more than one child/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /M-Pesa/ }));
    await user.click(screen.getByLabelText("This payment covers more than one child"));
    await user.type(amount(), "6000");
    await user.type(screen.getByLabelText("M-Pesa code"), "sgk3h7q2lx");
    await user.type(screen.getByLabelText("Whole transaction amount (KES)"), "5000");
    await user.click(submit());
    expect(screen.getByLabelText("Whole transaction amount (KES)")).toHaveAccessibleDescription(/can't be less than this child's amount/);
    await user.clear(screen.getByLabelText("Whole transaction amount (KES)"));
    await user.type(screen.getByLabelText("Whole transaction amount (KES)"), "10,000");
    await user.click(submit());
    await waitFor(() => expect(finance.recordPayment).toHaveBeenCalledTimes(1));
    expect(finance.recordPayment.mock.calls[0][0]).toMatchObject({
      method: "mpesa", reference: "sgk3h7q2lx", amount: "6000.00", transaction_total: "10000.00",
    });
  });

  it("puts the server's messages under the right field, naming earlier receipts", async () => {
    const user = setup();
    const msg = "M-Pesa SGK3H7Q2LX totals 10,000.00; receipt(s) RCT-2027-00003 (Ben Otieno, 8,000.00) already use 8,000.00, so at most 2,000.00 is left.";
    finance.recordPayment.mockRejectedValue(new ApiError(400, { amount: [msg], detail: "Check the form." }));
    await pickAmy(user);
    await user.click(screen.getByRole("radio", { name: /M-Pesa/ }));
    await user.type(amount(), "6000");
    await user.type(screen.getByLabelText("M-Pesa code"), "SGK3H7Q2LX");
    await user.click(submit());
    await waitFor(() => expect(amount()).toHaveAccessibleDescription(expect.stringContaining("RCT-2027-00003")));
    expect(screen.getByRole("alert")).toHaveTextContent("Check the form.");
    await waitFor(() => expect(amount()).toHaveFocus());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("retries with the same key after a lost answer, so one payment is never two receipts", async () => {
    const user = setup();
    finance.recordPayment.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(payment({ id: 12 }));
    await pickAmy(user);
    await user.type(amount(), "1000");
    await user.click(submit());
    expect(await screen.findByText(/couldn't confirm the payment was saved/)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/payments/12"));
    const keys = finance.recordPayment.mock.calls.map((c) => c[1]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("ignores a second press while the first is still saving", async () => {
    const user = setup();
    let finish!: (p: unknown) => void;
    finance.recordPayment.mockImplementation(() => new Promise((r) => (finish = r)));
    await pickAmy(user);
    await user.type(amount(), "1000");
    await user.click(submit());
    expect(screen.getByRole("button", { name: "Recording…" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Recording…" }));
    expect(finance.recordPayment).toHaveBeenCalledTimes(1);
    finish(payment());
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it("issues a fresh key when this form's earlier receipt was voided since", async () => {
    const user = setup();
    finance.recordPayment
      .mockRejectedValueOnce(new ApiError(409, { idempotency_key: ["voided"], receipt_number: "RCT-2027-00011" }))
      .mockResolvedValueOnce(payment({ id: 13 }));
    await pickAmy(user);
    await user.type(amount(), "1000");
    await user.click(submit());
    expect(await screen.findByText(/earlier receipt RCT-2027-00011 has since been voided/)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/payments/13"));
    const keys = finance.recordPayment.mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("when the key already made a receipt with other details, asks before recording again", async () => {
    const user = setup();
    finance.recordPayment
      .mockRejectedValueOnce(new ApiError(400, { idempotency_key: ["already used for receipt RCT-2027-00010 with a different amount"] }))
      .mockResolvedValueOnce(payment({ id: 14 }));
    await pickAmy(user);
    await user.type(amount(), "1000");
    await user.click(submit());
    expect(await screen.findByText(/already saved, with different details/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check today's payments" })).toHaveAttribute("href", `/portal/bursar/payments?from=${schoolToday()}&student=31`);
    await user.click(screen.getByRole("button", { name: /different payment: record it/ }));
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/portal/bursar/payments/14"));
    const keys = finance.recordPayment.mock.calls.map((c) => c[1]);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("refuses a future date", async () => {
    const user = setup();
    await pickAmy(user);
    await user.type(amount(), "1000");
    const date = screen.getByLabelText("Date paid");
    await user.clear(date);
    await user.type(date, "2999-01-01");
    await user.click(submit());
    expect(date).toHaveAccessibleDescription(/can't be in the future/);
    expect(finance.recordPayment).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const user = setup();
    await pickAmy(user);
    await screen.findByTestId("account-balance");
    await expectNoA11yViolations(document.body);
  });
});
