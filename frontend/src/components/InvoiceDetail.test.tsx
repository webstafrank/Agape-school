import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, invoice, line, LUNCH, resetFinanceMock } from "@/test/finance";
import { InvoiceDetail } from "./InvoiceDetail";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/invoices/7" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const WITH_DISCOUNT = invoice({
  lines: [
    line({ id: 1, amount: "18500.00" }),
    line({ id: 2, amount: "4500.00", description: "Lunch", fee_item: 3, fee_item_name: "Lunch" }),
    line({ id: 3, kind: "discount", amount: "1000.00", signed_amount: "-1000.00", description: "Sibling discount", fee_item: null, fee_item_name: null }),
  ],
  charges: "23000.00",
  discounts: "1000.00",
  total: "22000.00",
});

beforeEach(() => {
  resetFinanceMock();
  finance.invoice.mockResolvedValue(WITH_DISCOUNT);
});
afterEach(() => vi.restoreAllMocks());

const linesTable = () => screen.getByRole("heading", { name: /Charges and discounts/ }).parentElement!.querySelector("table")!;

describe("InvoiceDetail", () => {
  it("shows the header, the lines with discounts negative, and the API's totals", async () => {
    render(<InvoiceDetail id={7} />);
    expect(await screen.findByRole("heading", { name: "INV-2027-00007" })).toBeInTheDocument();
    expect(finance.invoice).toHaveBeenCalledWith(7);
    expect(screen.getByText("Amy Kamau")).toBeInTheDocument();
    expect(screen.getByText("ADM-31")).toBeInTheDocument();
    expect(screen.getByText("Grade 4 Blue (Grade 4)")).toBeInTheDocument();
    expect(screen.getByText(/Term: Term 2 2027/)).toBeInTheDocument();
    expect(screen.getByText(/by Bursara Example/)).toBeInTheDocument();
    const table = linesTable();
    expect(within(table).getByRole("rowheader", { name: /Sibling discount/ }).closest("tr")).toHaveTextContent("-KES 1,000.00");
    expect(within(table).getByRole("rowheader", { name: /^Tuition/ }).closest("tr")).toHaveTextContent("KES 18,500.00");
    expect(within(table).getByRole("rowheader", { name: "Charges" }).closest("tr")).toHaveTextContent("KES 23,000.00");
    expect(within(table).getByRole("rowheader", { name: "Discounts" }).closest("tr")).toHaveTextContent("-KES 1,000.00");
    expect(within(table).getByRole("rowheader", { name: "Total due" }).closest("tr")).toHaveTextContent("KES 22,000.00");
  });

  it("shows the API's total even if the lines would add up differently", async () => {
    // The page never re-adds lines: the server's total is the truth.
    finance.invoice.mockResolvedValue({ ...WITH_DISCOUNT, total: "21999.99" });
    render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    expect(within(linesTable()).getByRole("rowheader", { name: "Total due" }).closest("tr")).toHaveTextContent("KES 21,999.99");
  });

  it("adds an adjustment line after checking the amount", async () => {
    const user = userEvent.setup({ delay: null });
    render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    await user.click(screen.getByRole("radio", { name: /Discount/ }));
    await user.type(screen.getByLabelText("Description"), "Bursary");
    await user.type(screen.getByLabelText("Amount (KES)"), "1,000.555");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    expect(screen.getByLabelText("Amount (KES)")).toHaveAccessibleDescription("Use at most 2 decimal places (cents).");
    expect(finance.addInvoiceLine).not.toHaveBeenCalled();

    const updated = invoice({
      ...WITH_DISCOUNT,
      lines: [...WITH_DISCOUNT.lines, line({ id: 4, kind: "discount", amount: "2500.00", signed_amount: "-2500.00", description: "Bursary", fee_item: 3, fee_item_name: "Lunch" })],
      discounts: "3500.00",
      total: "19500.00",
    });
    finance.addInvoiceLine.mockResolvedValue(updated);
    await user.clear(screen.getByLabelText("Amount (KES)"));
    await user.type(screen.getByLabelText("Amount (KES)"), "2,500");
    await user.selectOptions(screen.getByLabelText("Fee item (optional)"), String(LUNCH.id));
    await user.click(screen.getByRole("button", { name: "Add line" }));
    expect(finance.addInvoiceLine).toHaveBeenCalledWith(7, { kind: "discount", description: "Bursary", amount: "2500.00", fee_item: LUNCH.id });
    expect(await screen.findByText("Line added. The total is updated.")).toBeInTheDocument();
    expect(within(linesTable()).getByRole("rowheader", { name: "Total due" }).closest("tr")).toHaveTextContent("KES 19,500.00");
    expect(screen.getByLabelText("Description")).toHaveValue("");
  });

  it("puts a server refusal on the field it is about", async () => {
    const user = userEvent.setup({ delay: null });
    finance.addInvoiceLine.mockRejectedValue(
      new ApiError(400, { amount: ["A discount of 50,000.00 is more than this invoice's total of 22,000.00."] }),
    );
    render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    await user.click(screen.getByRole("radio", { name: /Discount/ }));
    await user.type(screen.getByLabelText("Description"), "Too much");
    await user.type(screen.getByLabelText("Amount (KES)"), "50000");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    await waitFor(() => expect(screen.getByLabelText("Amount (KES)")).toHaveAccessibleDescription(/more than this invoice's total/));
    expect(screen.getByLabelText("Description")).toHaveValue("Too much");
  });

  it("voids only with a reason and an explicit confirm, then shows who, when and why", async () => {
    const user = userEvent.setup({ delay: null });
    render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    await user.click(screen.getByRole("button", { name: "Void invoice…" }));
    expect(screen.getByText(/Voiding cancels the whole invoice/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Void INV-2027-00007" }));
    expect(screen.getByLabelText("Why is it being voided?")).toHaveAccessibleDescription(/Say why this invoice is being voided/);
    expect(finance.voidInvoice).not.toHaveBeenCalled();

    finance.voidInvoice.mockResolvedValue({
      ...WITH_DISCOUNT, voided: true, voided_at: "2027-05-02T09:30:00Z", voided_by_name: "Bursara Example", void_reason: "Billed the wrong grade",
    });
    await user.type(screen.getByLabelText("Why is it being voided?"), "  Billed the wrong grade ");
    await user.click(screen.getByRole("button", { name: "Void INV-2027-00007" }));
    expect(finance.voidInvoice).toHaveBeenCalledWith(7, "Billed the wrong grade");
    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent(/Voided on 2 May 2027, .* by Bursara Example\./);
    expect(note).toHaveTextContent("Reason: Billed the wrong grade");
    // Nothing more can be done to a void invoice.
    expect(screen.queryByRole("button", { name: /Void/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add line" })).not.toBeInTheDocument();
    expect(screen.getByText("Invoice voided.")).toBeInTheDocument();
  });

  it("opens an already-void invoice with no actions", async () => {
    finance.invoice.mockResolvedValue({ ...WITH_DISCOUNT, voided: true, voided_at: "2027-05-02T09:30:00Z", voided_by_name: "Office", void_reason: "Duplicate" });
    render(<InvoiceDetail id={7} />);
    expect(await screen.findByRole("note")).toHaveTextContent("Reason: Duplicate");
    expect(screen.queryByRole("button", { name: /Void|Add line/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
  });

  it("prints from a button, with portal-only parts hidden on paper", async () => {
    const user = userEvent.setup({ delay: null });
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Print" }).parentElement).toHaveClass("print:hidden");
    expect(screen.getByText("Sindo Agape Education Center").parentElement).toHaveClass("hidden", "print:block");
    expect(screen.getByRole("heading", { name: "Add an adjustment" }).parentElement).toHaveClass("print:hidden");
  });

  it("says so when there is no such invoice", async () => {
    finance.invoice.mockRejectedValue(new ApiError(404, { detail: "Not found." }));
    render(<InvoiceDetail id={999} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't find that invoice.");
    expect(screen.getByRole("link", { name: "All invoices" })).toHaveAttribute("href", "/portal/bursar/invoices");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<InvoiceDetail id={7} />);
    await screen.findByRole("heading", { name: "INV-2027-00007" });
    await expectNoA11yViolations(container);
  });
});
