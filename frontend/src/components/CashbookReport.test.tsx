import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CashbookReport as Report } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, resetFinanceMock } from "@/test/finance";
import { CashbookReport } from "./CashbookReport";

const nav = { params: new URLSearchParams(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/portal/bursar/reports",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const zero = { total: "0.00", count: 0 };

function report(over: Partial<Report> = {}): Report {
  return {
    period: "month", label: "February 2027", start: "2027-02-01", end: "2027-02-28", term: null,
    previous: { date: "2027-01-01" }, next: { date: "2027-03-01" },
    money_in: {
      total: "9000.25", count: 3,
      by_method: [
        { method: "cash", label: "Cash", total: "5000.25", count: 1 },
        { method: "mpesa", label: "M-Pesa", total: "3000.00", count: 1 },
        { method: "bank", label: "Bank transfer or deposit", total: "1000.00", count: 1 },
        { method: "cheque", label: "Cheque", ...zero },
      ],
    },
    money_out: {
      total: "2000.10", count: 2,
      by_category: [{ id: 1, name: "Stationery", total: "1200.10", count: 1 }, { id: 2, name: "Repairs", total: "800.00", count: 1 }],
      by_method: [],
    },
    net: "7000.15",
    opening_balances: { total: "4500.00", count: 1 },
    voided: { payments: 1, expenses: 0 },
    breakdown: [
      { start: "2027-02-01", end: "2027-02-01", label: "Mon 1 Feb", money_in: "5000.25", money_out: "1200.10", net: "3800.15" },
      { start: "2027-02-02", end: "2027-02-02", label: "Tue 2 Feb", money_in: "0.00", money_out: "0.00", net: "0.00" },
      { start: "2027-02-28", end: "2027-02-28", label: "Sun 28 Feb", money_in: "4000.00", money_out: "800.00", net: "3200.00" },
    ],
    transactions: null,
    ...over,
  };
}

const DAY = report({
  period: "day", label: "Monday 1 February 2027", start: "2027-02-01", end: "2027-02-01",
  previous: { date: "2027-01-31" }, next: { date: "2027-02-02" },
  money_in: { ...report().money_in, total: "5000.25", count: 1 }, money_out: { ...report().money_out, total: "1200.10", count: 1 },
  net: "3800.15", opening_balances: zero, voided: { payments: 1, expenses: 0 },
  breakdown: [report().breakdown[0]],
  transactions: [
    { kind: "payment", id: 41, date: "2027-02-01", number: "RCT-2027-00041", party: "Amy Kamau", admission_no: "ADM-31", detail: "", method: "cash", method_label: "Cash", reference: "", money_in: "5000.25", money_out: null, voided: false, opening_balance: false },
    { kind: "expense", id: 7, date: "2027-02-01", number: "PV-2027-00007", party: "Juma Hardware", admission_no: "", detail: "Stationery", method: "cash", method_label: "Cash", reference: "", money_in: null, money_out: "1200.10", voided: false, opening_balance: false },
    { kind: "payment", id: 42, date: "2027-02-01", number: "RCT-2027-00042", party: "Ben Otieno", admission_no: "ADM-32", detail: "", method: "cheque", method_label: "Cheque", reference: "000123", money_in: "250.00", money_out: null, voided: true, opening_balance: false },
  ],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-05-10T08:00:00Z"));
  resetFinanceMock();
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
  finance.cashbook.mockResolvedValue(report());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CashbookReport", () => {
  it("shows this month's totals, splits and day-by-day breakdown, exactly", async () => {
    const { container } = render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    expect(await screen.findByRole("heading", { name: "February 2027" })).toBeInTheDocument();
    expect(finance.cashbook).toHaveBeenCalledWith({ period: "month" });
    expect(screen.getByText("Money in", { selector: "p" }).parentElement).toHaveTextContent("KES 9,000.25");
    expect(screen.getByText("Money out", { selector: "p" }).parentElement).toHaveTextContent("KES 2,000.10");
    expect(screen.getByText("Net", { selector: "p" }).parentElement).toHaveTextContent("KES 7,000.15");
    const methods = screen.getByRole("region", { name: "Money in by method" });
    expect(within(methods).queryByText("Cheque")).not.toBeInTheDocument(); // zero lines left out
    expect(within(methods).getByText("M-Pesa").parentElement).toHaveTextContent("KES 3,000.00 (1 payment)");
    expect(screen.getByText(/4,500.00 in 1 opening balance/)).toBeInTheDocument();
    expect(screen.getByText(/1 voided payment and 0 voided expenses/)).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(5); // head, 3 days, total
    expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("9,000.252,000.107,000.15");
    expect(screen.getByLabelText("Month")).toHaveValue("2027-02");
    await expectNoA11yViolations(container);
  });

  it("hides empty rows on request", async () => {
    vi.useRealTimers();
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await screen.findByRole("table");
    await userEvent.click(screen.getByLabelText("Hide rows with nothing recorded"));
    expect(within(screen.getByRole("table")).queryByText("Tue 2 Feb")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Sun 28 Feb")).toBeInTheDocument();
  });

  it("moves between periods through the URL", async () => {
    vi.useRealTimers();
    nav.params = new URLSearchParams("date=2027-02-14");
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await screen.findByRole("heading", { name: "February 2027" });
    expect(finance.cashbook).toHaveBeenCalledWith({ period: "month", date: "2027-02-14" });
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports?date=2027-01-01", { scroll: false });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports?date=2027-03-01", { scroll: false });
    await userEvent.click(screen.getByRole("button", { name: "This month" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports", { scroll: false });
    // Switching to a week keeps the day picked; a term starts at the current one.
    await userEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports?period=week&date=2027-02-14", { scroll: false });
    await userEvent.click(screen.getByRole("button", { name: "Term" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports?period=term", { scroll: false });
    expect(screen.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
  });

  it("disables Previous at the first term and picks terms from the term list", async () => {
    vi.useRealTimers();
    nav.params = new URLSearchParams("period=term");
    finance.cashbook.mockResolvedValue(report({ period: "term", label: "Term 2 2027", term: { id: 2, label: "Term 2 2027" }, previous: null, next: null }));
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await screen.findByRole("heading", { name: "Term 2 2027" });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.selectOptions(await screen.findByLabelText("Term"), "1");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports?period=term&term=1", { scroll: false });
  });

  it("explains when there are no terms to report on", async () => {
    nav.params = new URLSearchParams("period=term");
    finance.terms.mockResolvedValue([]);
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    expect(await screen.findByText(/No terms have been set up yet/)).toBeInTheDocument();
    expect(finance.cashbook).not.toHaveBeenCalled();
  });

  it("lists every transaction for a day, voids marked and uncounted, receipts linked for the bursar", async () => {
    nav.params = new URLSearchParams("period=day&date=2027-02-01");
    finance.cashbook.mockResolvedValue(DAY);
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    const section = await screen.findByRole("region", { name: "Every payment and expense" });
    const table = within(section).getByRole("table");
    expect(within(table).getAllByRole("link", { name: "RCT-2027-00041" })[0]).toHaveAttribute("href", "/portal/bursar/payments/41");
    expect(within(table).queryByRole("link", { name: "PV-2027-00007" })).not.toBeInTheDocument();
    const voided = within(table).getByText("RCT-2027-00042").closest("tr")!;
    expect(within(voided).getByText("Void")).toBeInTheDocument();
    expect(within(voided).getByText("250.00")).toHaveClass("line-through");
    expect(screen.getByLabelText("Day")).toHaveValue("2027-02-01");
  });

  it("gives the admin the same report with no links into the bursar's pages", async () => {
    nav.params = new URLSearchParams("period=day&date=2027-02-01");
    finance.cashbook.mockResolvedValue(DAY);
    render(<CashbookReport base="/portal/admin/finance" linkReceipts={false} />);
    await screen.findByRole("region", { name: "Every payment and expense" });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /void|record|delete|save/i })).not.toBeInTheDocument();
  });

  it("downloads the CSV for the period on screen", async () => {
    vi.useRealTimers();
    nav.params = new URLSearchParams("period=week&date=2027-02-14");
    const blob = new Blob(["x"], { type: "text/csv" });
    finance.cashbookCsv.mockResolvedValue({ blob, filename: "payments-expenses-week-2027-02-08.csv" });
    const createObjectURL = vi.fn(() => "blob:report");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await userEvent.click(await screen.findByRole("button", { name: "Download CSV" }));
    expect(finance.cashbookCsv).toHaveBeenCalledWith({ period: "week", date: "2027-02-14" });
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("says so when the download fails", async () => {
    vi.useRealTimers();
    finance.cashbookCsv.mockRejectedValue(new Error("offline"));
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await userEvent.click(await screen.findByRole("button", { name: "Download CSV" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't be downloaded");
  });

  it("says plainly when nothing happened in the period", async () => {
    finance.cashbook.mockResolvedValue(report({
      money_in: { ...report().money_in, total: "0.00", count: 0 }, money_out: { ...report().money_out, total: "0.00", count: 0, by_category: [] },
      net: "0.00", opening_balances: zero, voided: { payments: 0, expenses: 0 },
    }));
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    expect(await screen.findByText("Nothing was received or spent in this period.")).toBeInTheDocument();
  });

  // Critic round 1 regressions.
  it("falls back to the current term when the URL names a term that does not exist (no dead end)", async () => {
    nav.params = new URLSearchParams("period=term&term=999");
    finance.cashbook.mockResolvedValue(report({ period: "term", label: "Term 2 2027", term: { id: 2, label: "Term 2 2027" } }));
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    await screen.findByRole("heading", { name: "Term 2 2027" });
    expect(finance.cashbook).toHaveBeenCalledWith({ period: "term" });
    expect(finance.cashbook).not.toHaveBeenCalledWith({ period: "term", term: 999 });
  });

  it("still lists a day's entries when every one of them was voided", async () => {
    nav.params = new URLSearchParams("period=day&date=2027-02-01");
    finance.cashbook.mockResolvedValue({
      ...DAY,
      money_in: { ...DAY.money_in, total: "0.00", count: 0 }, money_out: { ...DAY.money_out, total: "0.00", count: 0, by_category: [] },
      net: "0.00", voided: { payments: 1, expenses: 0 },
      transactions: [DAY.transactions![2]],
    });
    render(<CashbookReport base="/portal/bursar/reports" linkReceipts />);
    const section = await screen.findByRole("region", { name: "Every payment and expense" });
    expect(within(within(section).getByRole("table")).getByText("RCT-2027-00042").closest("tr")!).toHaveTextContent("Void");
    expect(screen.queryByText("Nothing was received or spent in this period.")).not.toBeInTheDocument();
  });
});
