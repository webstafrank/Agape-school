import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, payment, receiptOf, resetFinanceMock, statement, TERM_1, TERM_2 } from "@/test/finance";
import { PaymentReceipt } from "./PaymentReceipt";
import { StudentReceipt } from "./StudentReceipt";
import { StudentReceipts } from "./StudentReceipts";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/payments/4" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

/** 25,000 by M-Pesa: 8,000 clears Term 1, 15,000 clears Term 2, 2,000 is credit. */
const SPREAD = payment({
  amount: "25000.00",
  method: "mpesa",
  method_label: "M-Pesa",
  reference: "SGK3H7Q2LX",
  transaction_total: "40000.00",
  note: "Aunt paid; call her about Term 3",
  allocation: {
    applied: [
      { invoice: 3, invoice_number: "INV-2027-00003", term: { id: TERM_1.id, label: TERM_1.label }, amount: "8000.00" },
      { invoice: 7, invoice_number: "INV-2027-00007", term: { id: TERM_2.id, label: TERM_2.label }, amount: "15000.00" },
    ],
    credit: "2000.00",
  },
});

beforeEach(() => {
  resetFinanceMock();
  finance.payment.mockResolvedValue(SPREAD);
  finance.statement.mockResolvedValue(statement({ balance: "-2000.00", credit: "2000.00" }));
});
afterEach(() => vi.restoreAllMocks());

describe("PaymentReceipt (bursar)", () => {
  it("shows everything a school receipt carries, with the amount in figures and words", async () => {
    render(<PaymentReceipt id={4} />);
    expect(await screen.findByRole("heading", { name: "RCT-2027-00004" })).toBeInTheDocument();
    expect(finance.payment).toHaveBeenCalledWith(4);
    expect(screen.getByText("Sindo Agape Education Center")).toBeInTheDocument();
    expect(screen.getByText("Your future is here.")).toBeInTheDocument();
    expect(screen.getByText("Amy Kamau")).toBeInTheDocument();
    expect(screen.getByText("ADM-31")).toBeInTheDocument();
    expect(screen.getByText("10 May 2027")).toBeInTheDocument();
    expect(screen.getByText("SGK3H7Q2LX")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-amount")).toHaveTextContent("KES 25,000.00");
    expect(screen.getByTestId("receipt-words")).toHaveTextContent("Kenya Shillings Twenty-Five Thousand Only");
    expect(screen.getByText(/Part of one payment of KES 40,000.00/)).toBeInTheDocument();
    expect(screen.getByText("Bursara Example")).toBeInTheDocument();
    const paid = screen.getByRole("heading", { name: "What this payment paid" }).parentElement!;
    expect(within(paid).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "Term 1 2027 (invoice INV-2027-00003)KES 8,000.00",
      "Term 2 2027 (invoice INV-2027-00007)KES 15,000.00",
      "Kept as credit for the next invoiceKES 2,000.00",
    ]);
    expect(await screen.findByTestId("receipt-balance")).toHaveTextContent("KES 2,000.00 in credit");
    // The office note is shown on screen to the bursar but kept off paper.
    expect(screen.getByText("Aunt paid; call her about Term 3").closest("p")).toHaveClass("print:hidden");
    expect(screen.getByRole("link", { name: /Record another payment/ })).toHaveAttribute("href", "/portal/bursar/payments/new");
  });

  it("prints with the browser's print dialog only when asked", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const user = userEvent.setup({ delay: null });
    render(<PaymentReceipt id={4} />);
    await screen.findByRole("heading", { name: "RCT-2027-00004" });
    expect(print).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Print receipt" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("voids with a required reason, then shows VOID and reloads the balance", async () => {
    const user = userEvent.setup({ delay: null });
    render(<PaymentReceipt id={4} />);
    await screen.findByRole("heading", { name: "RCT-2027-00004" });
    await screen.findByTestId("receipt-balance");
    await user.click(screen.getByRole("button", { name: "Void receipt…" }));
    await user.click(screen.getByRole("button", { name: "Void RCT-2027-00004" }));
    expect(screen.getByLabelText("Why is it being voided?")).toHaveAccessibleDescription(/Say why this receipt is being voided./);
    expect(finance.voidPayment).not.toHaveBeenCalled();

    finance.voidPayment.mockResolvedValue({
      ...SPREAD, voided: true, voided_at: "2027-05-10T09:00:00Z", voided_by_name: "Bursara Example", void_reason: "Wrong student",
    });
    finance.statement.mockResolvedValue(statement({ balance: "23000.00" }));
    await user.type(screen.getByLabelText("Why is it being voided?"), "Wrong student");
    await user.click(screen.getByRole("button", { name: "Void RCT-2027-00004" }));
    expect(finance.voidPayment).toHaveBeenCalledWith(4, "Wrong student");
    expect(await screen.findByRole("heading", { name: "This receipt is void" })).toBeInTheDocument();
    expect(screen.getByText("Reason: Wrong student")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "RCT-2027-00004 (VOID)" })).toBeInTheDocument();
    expect(screen.getByTestId("receipt-amount")).toHaveClass("line-through");
    expect(screen.getByRole("status")).toHaveTextContent("Receipt voided.");
    expect(screen.queryByRole("button", { name: "Void receipt…" })).not.toBeInTheDocument();
    await waitFor(() => expect(finance.statement).toHaveBeenCalledTimes(2));
  });

  it("shows a void receipt as void, with no allocation", async () => {
    finance.payment.mockResolvedValue({ ...SPREAD, voided: true, voided_at: "2027-05-10T09:00:00Z", voided_by_name: "Bursara Example", void_reason: "Cheque bounced" });
    render(<PaymentReceipt id={4} />);
    expect(await screen.findByRole("heading", { name: "This receipt is void" })).toBeInTheDocument();
    expect(screen.getByText("VOID")).toBeInTheDocument();
    expect(screen.getByText("Reason: Cheque bounced")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "What this payment paid" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("receipt-balance")).not.toBeInTheDocument();
  });

  it("says when the receipt doesn't exist", async () => {
    finance.payment.mockRejectedValue(new ApiError(404, { detail: "Not found." }));
    render(<PaymentReceipt id={999} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find that receipt.");
    expect(screen.getByRole("link", { name: "All payments" })).toHaveAttribute("href", "/portal/bursar/payments");
  });

  it("still shows the receipt when the balance can't load", async () => {
    finance.statement.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<PaymentReceipt id={4} />);
    expect(await screen.findByText("The account balance couldn't be loaded.")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-amount")).toHaveTextContent("KES 25,000.00");
  });

  it("has no accessibility violations", async () => {
    render(<PaymentReceipt id={4} />);
    await screen.findByTestId("receipt-balance");
    await expectNoA11yViolations(document.body);
  });
});

describe("student receipts", () => {
  it("lists the student's receipts newest first, each linking to its page", async () => {
    finance.myReceipts.mockResolvedValue([
      receiptOf(payment({ id: 2, receipt_number: "RCT-2027-00002", paid_on: "2027-02-01", amount: "5000.00" })),
      receiptOf(payment({ id: 4, receipt_number: "RCT-2027-00004", paid_on: "2027-05-10" })),
    ]);
    render(<StudentReceipts />);
    const links = await screen.findAllByRole("link", { name: /Open receipt/ });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/portal/student/receipts/4", "/portal/student/receipts/2"]);
    expect(links[0]).toHaveAccessibleName("Open receipt RCT-2027-00004, 10 May 2027, KES 18,500.00");
    expect(links[0]).toHaveTextContent("KES 18,500.00");
  });

  it("says when there are none yet", async () => {
    finance.myReceipts.mockResolvedValue([]);
    render(<StudentReceipts />);
    expect(await screen.findByText(/No receipts yet/)).toBeInTheDocument();
  });

  it("shows a student their own receipt with no office note, void details or void button", async () => {
    finance.myReceipt.mockResolvedValue(receiptOf(SPREAD));
    finance.myStatement.mockResolvedValue(statement({ balance: "-2000.00", credit: "2000.00" }));
    render(<StudentReceipt id={4} />);
    expect(await screen.findByRole("heading", { name: "RCT-2027-00004" })).toBeInTheDocument();
    expect(finance.myReceipt).toHaveBeenCalledWith(4);
    expect(finance.payment).not.toHaveBeenCalled();
    expect(screen.getByTestId("receipt-words")).toHaveTextContent("Kenya Shillings Twenty-Five Thousand Only");
    expect(await screen.findByTestId("receipt-balance")).toHaveTextContent("KES 2,000.00 in credit");
    expect(screen.queryByText(/Aunt paid/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Office note/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Void/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print receipt" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My receipts" })).toHaveAttribute("href", "/portal/student/receipts");
  });

  it("shows another student's receipt id as not found", async () => {
    finance.myReceipt.mockRejectedValue(new ApiError(404, { detail: "Not found." }));
    finance.myStatement.mockResolvedValue(statement());
    render(<StudentReceipt id={5} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find that receipt.");
    expect(screen.queryByText("Amy Kamau")).not.toBeInTheDocument();
  });
});
