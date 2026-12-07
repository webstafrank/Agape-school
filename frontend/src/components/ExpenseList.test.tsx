import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "@/test/axe";
import { expense, expenseSummary, finance, resetFinanceMock, UNIFORMS } from "@/test/finance";
import { currentUrl, setUrl, setUrlLag } from "@/test/url";
import { ExpenseList } from "./ExpenseList";

const nav = { replace: vi.fn() };
vi.mock("next/navigation", async () => ({
  usePathname: () => "/portal/bursar/expenses",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: (await import("@/test/url")).useUrlSearchParams,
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
  setUrl("/portal/bursar/expenses");
  nav.replace.mockReset();
  wide = true;
  finance.expenses.mockResolvedValue(LIST);
  finance.expenseSummary.mockResolvedValue(SUMMARY);
});
afterEach(() => {
  setUrlLag(false);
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

  it("keeps the table (and its hidden Receipt: labels) inside its own scroll box; long names wrap", async () => {
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    // position:absolute sr-only spans are clipped only by a positioned scroll box (the page scrolled sideways without it).
    expect(screen.getByRole("table").parentElement).toHaveClass("relative", "overflow-x-auto");
    expect(within(row("PV-2027-00044")).getByText("Kenya Power")).toHaveClass("wrap-anywhere");
    expect(within(row("PV-2027-00044")).getByText("Maintenance").closest("td")).toHaveClass("wrap-anywhere");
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
    setUrl("/portal/bursar/expenses?from=2027-04-01&to=2027-04-30&category=9&method=mpesa&status=open&receipt=has&payee=power");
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
    setUrl("/portal/bursar/expenses?from=2027-02-30&to=soon&category=777&method=bitcoin&status=constructor&receipt=__proto__");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(finance.expenses).toHaveBeenCalledWith(DEFAULT_API);
    expect(finance.expenseSummary).toHaveBeenCalledWith(DEFAULT_API);
    expect(screen.getByLabelText("Category")).toHaveValue("");
  });

  it("writes filter changes to the URL, leaving defaults out, and reloads the list for them", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.selectOptions(screen.getByLabelText("Method"), "cash");
    expect(currentUrl()).toBe("/portal/bursar/expenses?method=cash");
    await user.selectOptions(screen.getByLabelText("Category"), "2");
    expect(currentUrl()).toBe("/portal/bursar/expenses?category=2&method=cash");
    await user.selectOptions(screen.getByLabelText("Status"), "voided");
    await user.selectOptions(screen.getByLabelText("Receipt photo"), "missing");
    expect(currentUrl()).toBe("/portal/bursar/expenses?category=2&method=cash&status=voided&receipt=missing");
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(currentUrl()).toBe("/portal/bursar/expenses?from=2027-05-10&category=2&method=cash&status=voided&receipt=missing");
    // The list and the totals were asked again for exactly what the URL now says.
    const latest = { date_from: "2027-05-10", date_to: "2027-05-10", category: 2, method: "cash", voided: true, has_receipt: false };
    await waitFor(() => expect(finance.expenses).toHaveBeenLastCalledWith(latest));
    expect(finance.expenseSummary).toHaveBeenLastCalledWith(latest);
    expect(screen.getByLabelText("Method")).toHaveValue("cash");
  });

  it("changes filters after a hard load that already had a query (the router.replace no-op bug)", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/expenses?method=cash");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.selectOptions(screen.getByLabelText("Receipt photo"), "missing");
    expect(currentUrl()).toBe("/portal/bursar/expenses?method=cash&receipt=missing");
    expect(screen.getByLabelText("Receipt photo")).toHaveValue("missing");
    await waitFor(() => expect(finance.expenses).toHaveBeenLastCalledWith({ ...DEFAULT_API, method: "cash", has_receipt: false }));
  });

  it("asks the server once for the list and once for the totals per filter change, also with a lagging URL", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true);
    setUrl("/portal/bursar/expenses?method=cash");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(finance.expenses).toHaveBeenCalledTimes(1);
    expect(finance.expenseSummary).toHaveBeenCalledTimes(1);
    await user.selectOptions(screen.getByLabelText("Status"), "open");
    await screen.findByTestId("expenses-total");
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(finance.expenses).toHaveBeenCalledTimes(2);
    expect(finance.expenseSummary).toHaveBeenCalledTimes(2);
    expect(finance.expenses).toHaveBeenLastCalledWith({ ...DEFAULT_API, method: "cash", voided: false });
    await user.type(screen.getByLabelText("Paid to"), "njeri");
    await act(() => new Promise((r) => setTimeout(r, 450)));
    // Five keys, one search: the box waits for typing to stop.
    expect(finance.expenses).toHaveBeenCalledTimes(3);
    expect(finance.expenseSummary).toHaveBeenCalledTimes(3);
  });

  it("remembers the current filters for the voucher's back link (filter values only)", async () => {
    const user = userEvent.setup({ delay: null });
    window.sessionStorage.clear();
    setUrl("/portal/bursar/expenses?method=cash");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(window.sessionStorage.getItem("agape.expenses.lastQuery")).toBe("?method=cash");
    await user.selectOptions(screen.getByLabelText("Receipt photo"), "missing");
    await waitFor(() => expect(window.sessionStorage.getItem("agape.expenses.lastQuery")).toBe("?method=cash&receipt=missing"));
    window.sessionStorage.clear();
  });

  it("folds the filters behind a Filters button on phones that counts the active ones", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/expenses?from=2027-04-01&method=cash&payee=juma");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    const toggle = screen.getByRole("button", { name: "Filters (3 on)" });
    const panel = document.getElementById("expense-filters")!;
    expect(toggle).toHaveAttribute("aria-controls", "expense-filters");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveClass("sm:hidden"); // from sm up the filters are always open
    expect(panel).toHaveClass("hidden", "sm:block");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).not.toHaveClass("hidden");
    // Clear filters stays outside the fold, so it is one tap away on a phone.
    expect(panel).not.toContainElement(screen.getByRole("button", { name: "Clear filters" }));
  });

  it("names the Filters button plainly when nothing is filtered", async () => {
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(screen.getByRole("button", { name: "Filters" })).toHaveAttribute("aria-expanded", "false");
  });

  it("searches the payee on the server once typing pauses", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    const writes = vi.spyOn(window.history, "replaceState");
    await user.type(screen.getByLabelText("Paid to"), "njeri");
    expect(currentUrl()).toBe("/portal/bursar/expenses");
    await waitFor(() => expect(currentUrl()).toBe("/portal/bursar/expenses?payee=njeri"));
    expect(writes).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(finance.expenses).toHaveBeenLastCalledWith({ ...DEFAULT_API, payee: "njeri" }));
    expect(screen.getByLabelText("Paid to")).toHaveValue("njeri");
  });

  it("opens the missing-receipts chase view in one click, keeping the dates", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/expenses?from=2027-04-01");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.click(screen.getByRole("button", { name: "Show only these" }));
    expect(currentUrl()).toBe("/portal/bursar/expenses?from=2027-04-01&status=open&receipt=missing");
  });

  it("in the chase view, says so, offers the way back, and says when nothing is left to chase", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/expenses?status=open&receipt=missing");
    finance.expenses.mockResolvedValue([]);
    finance.expenseSummary.mockResolvedValue(expenseSummary());
    render(<ExpenseList />);
    expect(await screen.findByText(/No missing receipts here/)).toBeInTheDocument();
    expect(finance.expenses).toHaveBeenCalledWith({ ...DEFAULT_API, voided: false, has_receipt: false });
    expect(screen.getByText("Showing only open expenses with no receipt photo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show only these" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show every expense" }));
    expect(currentUrl()).toBe("/portal/bursar/expenses");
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
    setUrl("/portal/bursar/expenses?method=cheque");
    render(<ExpenseList />);
    expect(await screen.findByText(/No expenses match these filters/)).toBeInTheDocument();
  });

  it("refuses a From date after the To date without asking the server", async () => {
    setUrl("/portal/bursar/expenses?from=2027-05-09&to=2027-05-01");
    render(<ExpenseList />);
    expect(await screen.findByText(/From date is after the To date/)).toBeInTheDocument();
    expect(finance.expenses).not.toHaveBeenCalled();
  });

  /** Lets the payee box's 300 ms wait run out (and then some), with real timers. */
  const pastDebounce = () => act(() => new Promise((r) => setTimeout(r, 450)));

  it("clears every filter at once, the payee box included, for good (hard load with a payee)", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true); // the URL reaches the components a beat late, as in a browser
    setUrl("/portal/bursar/expenses?method=cash&payee=njeri");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    expect(screen.getByLabelText("Paid to")).toHaveValue("njeri");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await pastDebounce();
    expect(currentUrl()).toBe("/portal/bursar/expenses");
    expect(screen.getByLabelText("Paid to")).toHaveValue("");
    expect(finance.expenses).toHaveBeenLastCalledWith(DEFAULT_API);
    expect(finance.expenseSummary).toHaveBeenLastCalledWith(DEFAULT_API);
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("clears a payee that was just typed, and drops a search still waiting to be sent", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true);
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.type(screen.getByLabelText("Paid to"), "njeri");
    await pastDebounce();
    expect(currentUrl()).toBe("/portal/bursar/expenses?payee=njeri");
    await waitFor(() => expect(finance.expenses).toHaveBeenLastCalledWith({ ...DEFAULT_API, payee: "njeri" }));
    // More typing, then Clear before its 300 ms are up: the pending "njerix" must never be sent.
    await user.type(screen.getByLabelText("Paid to"), "x");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await pastDebounce();
    expect(currentUrl()).toBe("/portal/bursar/expenses");
    expect(screen.getByLabelText("Paid to")).toHaveValue("");
    expect(finance.expenses).toHaveBeenLastCalledWith(DEFAULT_API);
    expect(finance.expenses).not.toHaveBeenCalledWith(expect.objectContaining({ payee: "njerix" }));
  });

  it("keeps typing that happens while its own earlier search is still reaching the URL", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true);
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    await user.type(screen.getByLabelText("Paid to"), "nj");
    await pastDebounce();
    await user.type(screen.getByLabelText("Paid to"), "eri");
    expect(screen.getByLabelText("Paid to")).toHaveValue("njeri");
    await pastDebounce();
    expect(currentUrl()).toBe("/portal/bursar/expenses?payee=njeri");
    expect(screen.getByLabelText("Paid to")).toHaveValue("njeri");
  });

  it("follows the URL when it changes from elsewhere (Back, a link)", async () => {
    setUrl("/portal/bursar/expenses?payee=juma");
    render(<ExpenseList />);
    await screen.findByTestId("expenses-total");
    act(() => window.history.replaceState(null, "", "/portal/bursar/expenses?payee=otieno"));
    expect(screen.getByLabelText("Paid to")).toHaveValue("otieno");
    await pastDebounce();
    expect(currentUrl()).toBe("/portal/bursar/expenses?payee=otieno");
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
