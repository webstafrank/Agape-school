import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "@/test/axe";
import { expense, expenseSummary, finance, resetFinanceMock, UNIFORMS } from "@/test/finance";
import { ExpenseList } from "./ExpenseList";

const nav = { params: new URLSearchParams(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/portal/bursar/expenses",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));
let wide = true;
vi.mock("@/lib/useMediaQuery", () => ({ useMediaQuery: () => wide }));

const LIST = [
  expense({ id: 44, voucher_number: "PV-2027-00044", amount: "0.20", payee: "Kenya Power", category: { id: 3, name: "Maintenance", is_active: true },
    method: "mpesa", method_label: "M-Pesa", reference: "SGK3H7Q2LX", description: "Token for May", receipt_url: "https://res.cloudinary.com/a/r.jpg", has_receipt: true }),
  expense({ id: 43, voucher_number: "PV-2027-00043", amount: "9999.00", voided: true, void_reason: "Entered twice", description: "Duplicate" }),
  expense({ id: 42, voucher_number: "PV-2027-00042", amount: "0.10", category: { id: UNIFORMS.id, name: UNIFORMS.name, is_active: false } }),
];
const SUMMARY = expenseSummary({ count: 3, open_count: 2, open_total: "0.30", voided_count: 1, missing_receipt_count: 1, missing_receipt_total: "0.10" });
const DEFAULT_API = { date_from: "2027-05-01", date_to: "2027-05-10" };

beforeEach(() => {
  // 08:00 UTC on 10 May 2027 = 11:00 in Nairobi.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-05-10T08:00:00Z"));
  resetFinanceMock();
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
  wide = true;
  finance.expenses.mockResolvedValue(LIST);
  finance.expenseSummary.mockResolvedValue(SUMMARY);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const row = (voucher: string) => screen.getByRole("link", { name: new RegExp(`^Voucher ${voucher} `) }).closest("tr")!;

describe("ExpenseList", () => {
  it("loads this month, newest first as sent, with totals from the summary for the same filters", async () => {
    render(<ExpenseList />);
    expect(await screen.findByTestId("expenses-total")).toHaveTextContent("KES 0.30");
    expect(finance.expenses).toHaveBeenCalledWith(DEFAULT_API);
    expect(finance.expenseSummary).toHaveBeenCalledWith(DEFAULT_API);
    expect(screen.getByTestId("expenses-counts")).toHaveTextContent("2 open expenses · 1 voided voucher, not counted");
    expect(screen.getByTestId("expenses-missing")).toHaveTextContent("1 expense worth KES 0.10 with no receipt photo");
    const vouchers = screen.getAllByRole("link", { name: /^Voucher PV-/ }).map((a) => a.textContent);
    expect(vouchers).toEqual(["PV-2027-00044", "PV-2027-00043", "PV-2027-00042"]);
    expect(screen.getByRole("link", { name: /^Voucher PV-2027-00044 / })).toHaveAttribute("href", "/portal/bursar/expenses/44");
    expect(screen.getByLabelText("From")).toHaveValue("2027-05-01");
    expect(screen.getByLabelText("To")).toHaveValue("2027-05-10");
  });

  it("marks voided rows and strikes their amount; open rows say whether a receipt photo is attached", async () => {
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    const voided = row("PV-2027-00043");
    expect(within(voided).getByText("Voided")).toBeInTheDocument();
    expect(within(voided).getByText("KES 9,999.00")).toHaveClass("line-through");
    expect(within(voided).queryByText("Missing")).not.toBeInTheDocument();
    expect(within(row("PV-2027-00044")).getByText("Photo")).toBeInTheDocument();
    expect(within(row("PV-2027-00042")).getByText("Missing")).toBeInTheDocument();
    expect(within(row("PV-2027-00044")).getByText("SGK3H7Q2LX")).toBeInTheDocument();
  });

  it("shows the first line of a multi-line description and how many more lines it has", async () => {
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    const r = row("PV-2027-00042");
    expect(within(r).getByText("2 bags of maize")).toBeInTheDocument();
    expect(within(r).getByText("+1 more line")).toBeInTheDocument();
    expect(within(r).getByText("2 bags of maize").parentElement).toHaveAttribute("title", "2 bags of maize\n1 tin of cooking oil");
  });

  it("still shows an inactive category on old expenses and offers it in the filter", async () => {
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(within(row("PV-2027-00042")).getByText("Uniforms")).toBeInTheDocument();
    expect(within(row("PV-2027-00042")).getByText("(inactive)")).toBeInTheDocument();
    expect(finance.expenseCategories).toHaveBeenCalledWith(true);
    const options = Array.from((screen.getByLabelText("Category") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toEqual(["All categories", "Food", "Maintenance", "Salaries", "Uniforms (inactive)"]);
  });

  it("reads every filter from the URL and sends the same filters to the list and the summary", async () => {
    nav.params = new URLSearchParams("from=2027-04-01&to=2027-04-30&category=9&method=mpesa&status=open&receipt=has&payee=power");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    const api = { date_from: "2027-04-01", date_to: "2027-04-30", category: 9, method: "mpesa", voided: false, has_receipt: true, payee: "power" };
    expect(finance.expenses).toHaveBeenCalledWith(api);
    expect(finance.expenseSummary).toHaveBeenCalledWith(api);
    expect(screen.getByLabelText("Category")).toHaveValue("9");
    expect(screen.getByLabelText("Method")).toHaveValue("mpesa");
    expect(screen.getByLabelText("Status")).toHaveValue("open");
    expect(screen.getByLabelText("Receipt photo")).toHaveValue("has");
    expect(screen.getByLabelText("Paid to")).toHaveValue("power");
  });

  it("ignores junk in the URL, including a category that doesn't exist", async () => {
    nav.params = new URLSearchParams("from=2027-02-30&to=soon&category=777&method=bitcoin&status=constructor&receipt=__proto__");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(finance.expenses).toHaveBeenCalledWith(DEFAULT_API);
    expect(finance.expenseSummary).toHaveBeenCalledWith(DEFAULT_API);
    expect(screen.getByLabelText("Category")).toHaveValue("");
  });

  it("writes filter changes to the URL, leaving defaults out", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.selectOptions(screen.getByLabelText("Method"), "cash");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?method=cash");
    await user.selectOptions(screen.getByLabelText("Category"), "2");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?category=2");
    await user.selectOptions(screen.getByLabelText("Status"), "voided");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?status=voided");
    await user.selectOptions(screen.getByLabelText("Receipt photo"), "missing");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?receipt=missing");
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?from=2027-05-10");
  });

  it("searches the payee on the server once typing pauses", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.type(screen.getByLabelText("Paid to"), "njeri");
    expect(nav.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?payee=njeri"));
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it("opens the missing-receipts chase view in one click, keeping the dates", async () => {
    const user = userEvent.setup({ delay: null });
    nav.params = new URLSearchParams("from=2027-04-01");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.click(screen.getByRole("button", { name: "Show only these" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses?from=2027-04-01&status=open&receipt=missing");
  });

  it("in the chase view, says so, offers the way back, and says when nothing is left to chase", async () => {
    const user = userEvent.setup({ delay: null });
    nav.params = new URLSearchParams("status=open&receipt=missing");
    finance.expenses.mockResolvedValue([]);
    finance.expenseSummary.mockResolvedValue(expenseSummary());
    render(<ExpenseList />);
    expect(await screen.findByText(/No missing receipts here/)).toBeInTheDocument();
    expect(finance.expenses).toHaveBeenCalledWith({ ...DEFAULT_API, voided: false, has_receipt: false });
    expect(screen.getByText("Showing only open expenses with no receipt photo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show only these" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show every expense" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses");
  });

  it("hides the chase button when every receipt is in", async () => {
    finance.expenseSummary.mockResolvedValue(expenseSummary({ count: 1, open_count: 1, open_total: "5.00" }));
    render(<ExpenseList />);
    expect(await screen.findByTestId("expenses-missing")).toHaveTextContent("None. Every open expense here has a receipt photo.");
    expect(screen.queryByRole("button", { name: "Show only these" })).not.toBeInTheDocument();
  });

  it("says what to do when the range is empty, and differently when filters match nothing", async () => {
    finance.expenses.mockResolvedValue([]);
    finance.expenseSummary.mockResolvedValue(expenseSummary());
    const { unmount } = render(<ExpenseList />);
    expect(await screen.findByText(/No expenses in these dates\. Record one/)).toBeInTheDocument();
    unmount();
    nav.params = new URLSearchParams("method=cheque");
    render(<ExpenseList />);
    expect(await screen.findByText(/No expenses match these filters/)).toBeInTheDocument();
  });

  it("refuses a From date after the To date without asking the server", async () => {
    nav.params = new URLSearchParams("from=2027-05-09&to=2027-05-01");
    render(<ExpenseList />);
    expect(await screen.findByText(/From date is after the To date/)).toBeInTheDocument();
    expect(finance.expenses).not.toHaveBeenCalled();
  });

  it("clears every filter at once, the payee box included", async () => {
    const user = userEvent.setup({ delay: null });
    nav.params = new URLSearchParams("method=cash&payee=juma");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/expenses");
  });

  it("offers Record an expense and the categories page from the list", async () => {
    render(<ExpenseList />);
    expect(screen.getByRole("link", { name: "Record an expense" })).toHaveAttribute("href", "/portal/bursar/expenses/new");
    expect(screen.getByRole("link", { name: "Expense categories" })).toHaveAttribute("href", "/portal/bursar/expenses/categories");
    await screen.findByTestId("expenses-total");
  });

  it("shows cards on phones, each read out in full", async () => {
    wide = false;
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const card = screen.getByRole("link", { name: /^Voucher PV-2027-00042 / });
    expect(card).toHaveAccessibleName("Voucher PV-2027-00042 to Mama Njeri Groceries, 10 May 2027, KES 0.10, Open, Receipt Missing");
    expect(within(card).getByText("+1 more line")).toBeInTheDocument();
  });

  it("still lists expenses when the totals fail", async () => {
    finance.expenseSummary.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ExpenseList />);
    expect(await screen.findByText("The totals couldn't be loaded.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^Voucher PV-2027-00044 / })).toBeInTheDocument();
  });

  it("has no accessibility violations, wide and narrow", async () => {
    const { container, unmount } = render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await act(async () => {});
    await expectNoA11yViolations(container);
    unmount();
    wide = false;
    const narrow = render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await expectNoA11yViolations(narrow.container);
  });
});
