import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { expense, finance, resetFinanceMock } from "@/test/finance";
import { ExpenseVoucher } from "./ExpenseVoucher";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/expenses/42" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const RECEIPT = "https://res.cloudinary.com/agape/image/upload/r42.jpg";
/** KES 4,500.50 by cheque, itemised over three lines, with a receipt photo. */
const CHEQUE = expense({
  amount: "4500.50", method: "cheque", method_label: "Cheque", reference: "000123",
  description: "Repairs to the Grade 4 door\nNew hinges (2)\nLabour", receipt_url: RECEIPT, has_receipt: true,
});
const VOIDED = {
  ...CHEQUE, voided: true, voided_at: "2027-05-11T07:30:00Z", voided_by_name: "Bursara Example", void_reason: "Entered twice",
};

beforeEach(() => {
  resetFinanceMock();
  finance.expense.mockResolvedValue(CHEQUE);
});
afterEach(() => vi.restoreAllMocks());

describe("ExpenseVoucher", () => {
  it("shows everything a payment voucher carries, with the amount in figures and words", async () => {
    render(<ExpenseVoucher id={42} />);
    expect(await screen.findByRole("heading", { name: "PV-2027-00042" })).toBeInTheDocument();
    expect(finance.expense).toHaveBeenCalledWith(42);
    expect(screen.getByText("Payment voucher")).toBeInTheDocument();
    expect(screen.getByText("Sindo Agape Education Center")).toBeInTheDocument();
    expect(screen.getByText("Your future is here.")).toBeInTheDocument();
    expect(screen.getByText("Mama Njeri Groceries")).toBeInTheDocument();
    expect(screen.getByText("10 May 2027")).toBeInTheDocument();
    expect(screen.getByText("Food")).toBeInTheDocument();
    expect(screen.getByText("Cheque", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("000123")).toBeInTheDocument();
    expect(screen.getByTestId("voucher-amount")).toHaveTextContent("KES 4,500.50");
    expect(screen.getByTestId("voucher-words")).toHaveTextContent("Kenya Shillings Four Thousand Five Hundred and Cents Fifty Only");
    expect(screen.getByText(/Recorded 10 May 2027, .* by Bursara Example/)).toBeInTheDocument();
  });

  it("keeps the description's line breaks, on screen and on paper", async () => {
    render(<ExpenseVoucher id={42} />);
    const desc = await screen.findByTestId("voucher-description");
    // The text node holds the real newlines; whitespace-pre-line shows them as breaks.
    expect(desc.textContent).toBe("Repairs to the Grade 4 door\nNew hinges (2)\nLabour");
    expect(desc).toHaveClass("whitespace-pre-line", "print:hidden");
    // On paper: one block per line (never split across columns), hidden from screen readers (a copy).
    const paper = screen.getByTestId("voucher-description-print");
    expect(paper).toHaveAttribute("aria-hidden", "true");
    expect(paper).toHaveClass("hidden", "print:block", "print:text-sm");
    expect([...paper.children].map((c) => c.textContent)).toEqual(["Repairs to the Grade 4 door", "New hinges (2)", "Labour"]);
    for (const line of paper.children) expect(line).toHaveClass("block", "break-inside-avoid");
  });

  const columnsOf = (el: HTMLElement) => Number(el.className.match(/print:columns-(\d+)/)?.[1] ?? 1);

  it("prints a long itemised list in columns, every line kept, a blank line as a half-line gap", async () => {
    const description = Array.from({ length: 60 }, (_, i) => (i === 30 ? "" : `Item ${i + 1}`)).join("\n");
    finance.expense.mockResolvedValue({ ...CHEQUE, description });
    render(<ExpenseVoucher id={42} />);
    const paper = await screen.findByTestId("voucher-description-print");
    expect(columnsOf(paper)).toBeGreaterThanOrEqual(2);
    expect(paper.children).toHaveLength(60);
    expect(paper.children[30]).toHaveTextContent("");
    expect(paper.children[30]).toHaveClass("h-[0.5lh]");
    expect(paper.children[59].textContent).toBe("Item 60");
  });

  it("prints 250 one-character lines in many narrow columns of type no smaller than 11px", async () => {
    finance.expense.mockResolvedValue({ ...CHEQUE, description: Array(250).fill("a").join("\n") });
    render(<ExpenseVoucher id={42} />);
    const paper = await screen.findByTestId("voucher-description-print");
    expect(columnsOf(paper)).toBeGreaterThanOrEqual(6);
    expect(paper).toHaveClass("print:text-[11px]");
    expect(paper.children).toHaveLength(250);
  });

  it("gives the description less room, so more columns, when the other fields are long and it is void", async () => {
    const description = Array.from({ length: 30 }, (_, i) => `Item ${i + 1}: bag of maize`).join("\n");
    finance.expense.mockResolvedValue({ ...CHEQUE, description });
    const { unmount } = render(<ExpenseVoucher id={42} />);
    const roomy = columnsOf(await screen.findByTestId("voucher-description-print"));
    unmount();
    finance.expense.mockResolvedValue({
      ...VOIDED, description, payee: "Mama Njeri Groceries and General Supplies Limited ".repeat(4).slice(0, 200),
      void_reason: "Entered twice by mistake; the correct voucher was recorded straight after. ".repeat(4).slice(0, 300),
      receipt_url: `https://res.cloudinary.com/agape/image/upload/${"r".repeat(440)}.jpg`,
    });
    render(<ExpenseVoucher id={42} />);
    expect(columnsOf(await screen.findByTestId("voucher-description-print"))).toBeGreaterThan(roomy);
  });

  it("opens the receipt photo in a new tab, safely, and prints its address", async () => {
    render(<ExpenseVoucher id={42} />);
    const link = await screen.findByRole("link", { name: /Open the receipt photo/ });
    expect(link).toHaveAttribute("href", RECEIPT);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleName(/^Open the receipt photo ?\(opens in a new tab\)$/);
    expect(screen.getByText(RECEIPT)).toHaveClass("hidden", "print:block");
  });

  it("says to file the paper receipt when there is no photo", async () => {
    finance.expense.mockResolvedValue(expense());
    render(<ExpenseVoucher id={42} />);
    expect(await screen.findByText(/No photo attached\. File the paper receipt/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /receipt photo/ })).not.toBeInTheDocument();
  });

  it("has prepared, approved and received signature lines, with the preparer filled in", async () => {
    render(<ExpenseVoucher id={42} />);
    const sigs = await screen.findByTestId("voucher-signatures");
    expect(within(sigs).getByText("Prepared by")).toBeInTheDocument();
    expect(within(sigs).getByText("Approved by")).toBeInTheDocument();
    expect(within(sigs).getByText("Received by (payee)")).toBeInTheDocument();
    expect(within(sigs).getAllByText("Signature")).toHaveLength(3);
    expect(within(sigs).getAllByText("Date")).toHaveLength(3);
    expect(within(sigs).getByText("Bursara Example")).toBeInTheDocument();
  });

  it("offers print and record-another, never edit or delete; print is left to the bursar", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const user = userEvent.setup({ delay: null });
    render(<ExpenseVoucher id={42} />);
    await screen.findByRole("heading", { name: "PV-2027-00042" });
    expect(print).not.toHaveBeenCalled(); // no auto-print
    expect(screen.getByRole("link", { name: "Record another expense" })).toHaveAttribute("href", "/portal/bursar/expenses/new");
    expect(screen.getByRole("link", { name: "All expenses" })).toHaveAttribute("href", "/portal/bursar/expenses");
    expect(screen.queryByRole("button", { name: /edit|delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /edit|delete/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Print voucher" }));
    expect(print).toHaveBeenCalledTimes(1);
    // Buttons and the void form stay off paper.
    expect(screen.getByRole("button", { name: "Print voucher" }).closest(".print\\:hidden")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Void this voucher" }).closest("section")).toHaveClass("print:hidden");
  });

  it("marks a voided voucher VOID with when, who and why, strikes the amount and offers no void", async () => {
    finance.expense.mockResolvedValue(VOIDED);
    render(<ExpenseVoucher id={42} />);
    expect(await screen.findByRole("heading", { name: "PV-2027-00042 (VOID)" })).toBeInTheDocument();
    const note = screen.getByRole("note", { name: "This voucher is void" });
    expect(note).toHaveTextContent(/Voided on 11 May 2027, .* by Bursara Example\./);
    expect(note).toHaveTextContent("Reason: Entered twice");
    expect(screen.getByText("VOID")).toBeInTheDocument();
    expect(screen.getByTestId("voucher-amount")).toHaveClass("line-through");
    expect(screen.queryByRole("button", { name: /Void voucher/ })).not.toBeInTheDocument();
  });

  it("notes when the category has since been deactivated", async () => {
    finance.expense.mockResolvedValue(expense({ category: { id: 9, name: "Uniforms", is_active: false } }));
    render(<ExpenseVoucher id={42} />);
    expect(await screen.findByText("Uniforms")).toBeInTheDocument();
    expect(screen.getByText("(category now inactive)")).toBeInTheDocument();
  });

  it("voids with a required reason and a confirm step, then shows VOID without a reload", async () => {
    const user = userEvent.setup({ delay: null });
    finance.voidExpense.mockResolvedValue(VOIDED);
    render(<ExpenseVoucher id={42} />);
    await user.click(await screen.findByRole("button", { name: "Void voucher…" }));
    const reason = screen.getByLabelText("Why is it being voided?");
    // Blank, spaces only and invisible characters only are all refused before sending.
    for (const blank of ["", "   ", "​​"]) {
      await user.clear(reason);
      if (blank) await user.type(reason, blank);
      await user.click(screen.getByRole("button", { name: "Void PV-2027-00042" }));
      expect(reason).toHaveAccessibleDescription(/Say why this voucher is being voided\./);
    }
    expect(finance.voidExpense).not.toHaveBeenCalled();
    await user.clear(reason);
    await user.type(reason, "  Entered twice ");
    await user.click(screen.getByRole("button", { name: "Void PV-2027-00042" }));
    expect(finance.voidExpense).toHaveBeenCalledWith(42, "Entered twice");
    expect(await screen.findByRole("heading", { name: "PV-2027-00042 (VOID)" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Voucher voided.");
    expect(screen.queryByRole("button", { name: /Void/ })).not.toBeInTheDocument();
    expect(finance.expense).toHaveBeenCalledTimes(1); // updated in place, not reloaded
  });

  it("can be backed out of with Keep voucher", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ExpenseVoucher id={42} />);
    await user.click(await screen.findByRole("button", { name: "Void voucher…" }));
    await user.click(screen.getByRole("button", { name: "Keep voucher" }));
    expect(screen.queryByLabelText("Why is it being voided?")).not.toBeInTheDocument();
    expect(finance.voidExpense).not.toHaveBeenCalled();
  });

  it("shows the server's refusal under the reason", async () => {
    const user = userEvent.setup({ delay: null });
    finance.voidExpense.mockRejectedValue(new ApiError(400, { detail: "PV-2027-00042 is already void." }));
    render(<ExpenseVoucher id={42} />);
    await user.click(await screen.findByRole("button", { name: "Void voucher…" }));
    await user.type(screen.getByLabelText("Why is it being voided?"), "Typo");
    await user.click(screen.getByRole("button", { name: "Void PV-2027-00042" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Why is it being voided?")).toHaveAccessibleDescription(expect.stringContaining("already void")),
    );
  });

  it("goes back to the list with the filters the bursar came from", async () => {
    window.sessionStorage.setItem("agape.expenses.lastQuery", "?method=cash&receipt=missing");
    render(<ExpenseVoucher id={42} />);
    const back = await screen.findByRole("link", { name: "All expenses" });
    expect(back).toHaveAttribute("href", "/portal/bursar/expenses?method=cash&receipt=missing");
    window.sessionStorage.clear();
  });

  it("falls back to the plain list when nothing (or junk) was remembered", async () => {
    window.sessionStorage.setItem("agape.expenses.lastQuery", "method=bitcoin&evil=1");
    render(<ExpenseVoucher id={42} />);
    expect(await screen.findByRole("link", { name: "All expenses" })).toHaveAttribute("href", "/portal/bursar/expenses");
    window.sessionStorage.clear();
  });

  it("says so when the voucher doesn't exist", async () => {
    finance.expense.mockRejectedValue(new ApiError(404, { detail: "Not found." }));
    render(<ExpenseVoucher id={999} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find that voucher.");
    expect(screen.getByRole("link", { name: "All expenses" })).toHaveAttribute("href", "/portal/bursar/expenses");
  });

  it("has no accessibility violations, open or void", async () => {
    const { container, unmount } = render(<ExpenseVoucher id={42} />);
    await screen.findByRole("heading", { name: "PV-2027-00042" });
    await expectNoA11yViolations(container);
    unmount();
    finance.expense.mockResolvedValue(VOIDED);
    const voided = render(<ExpenseVoucher id={42} />);
    await screen.findByRole("heading", { name: "PV-2027-00042 (VOID)" });
    await expectNoA11yViolations(voided.container);
  });
});
