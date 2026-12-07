import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BalancesReport as Report } from "@/lib/api";
import { balanceRow } from "@/test/finance";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, resetFinanceMock } from "@/test/finance";
import { BalancesReport } from "./BalancesReport";

const nav = { params: new URLSearchParams(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/portal/bursar/reports/balances",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const ROWS = [
  balanceRow({
    id: 2, name: "Ben Otieno", billed: "20000.00", term_outstanding: "20000.00", arrears: "19750.50", outstanding: "39750.50", balance: "39750.50",
    school_class: { id: 2, name: "Grade 4 Red", grade: "grade-4", grade_label: "Grade 4", year: 2027 },
  }),
  balanceRow({ id: 1, name: "Amy Kamau", billed: "20000.00", paid: "5249.50", term_outstanding: "14750.50", outstanding: "14750.50", balance: "14750.50" }),
  balanceRow({
    id: 5, name: "Eve Wanjiru", arrears: "100.00", later: "50.00", outstanding: "150.00", balance: "150.00",
    student: { id: 5, name: "Eve Wanjiru", admission_no: "ADM-5", is_active: false },
  }),
  balanceRow({
    id: 3, name: "Cal Mwangi", credit: "6000.00", balance: "-6000.00",
    school_class: { id: 3, name: "Grade 7 Gold", grade: "grade-7", grade_label: "Grade 7", year: 2027 },
  }),
];

const REPORT: Report = {
  term: { id: 2, label: "Term 2 2027", start_date: "2027-05-03", end_date: "2027-08-06" },
  as_at: "2027-05-10",
  summary: {
    students: 4, owing: 3, with_arrears: 2, in_credit: 1, billed: "40000.00", paid: "5249.50", term_outstanding: "34750.50",
    arrears: "19850.50", later: "50.00", outstanding: "54651.00", credit: "6000.00", balance: "48651.00",
  },
  rows: ROWS,
};

beforeEach(() => {
  resetFinanceMock();
  nav.params = new URLSearchParams();
  nav.replace.mockReset();
  finance.balances.mockResolvedValue(REPORT);
});

const tile = (label: string) => screen.getByText(label, { selector: "p" }).parentElement!;

describe("BalancesReport", () => {
  it("shows every account for the current term with exact totals, arrears split out, credit and leavers marked", async () => {
    const { container } = render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    expect(await screen.findByRole("heading", { name: "Term 2 2027" })).toBeInTheDocument();
    expect(finance.balances).toHaveBeenCalledWith({});
    expect(tile("Total owed")).toHaveTextContent("KES 54,651.00");
    expect(tile("Total owed")).toHaveTextContent("3 students owing");
    expect(tile("Of which arrears")).toHaveTextContent("KES 19,850.50");
    expect(tile("Owed on this term")).toHaveTextContent("KES 34,750.50");
    expect(tile("Owed on this term")).toHaveTextContent("KES 40,000.00 billed, KES 5,249.50 paid");
    expect(tile("Credit held")).toHaveTextContent("KES 6,000.00");
    const table = screen.getByRole("table");
    const ben = within(table).getByRole("row", { name: /Ben Otieno/ });
    expect(ben).toHaveTextContent("Grade 4 Red20,000.000.0020,000.0019,750.5039,750.50");
    expect(within(table).getByRole("row", { name: /Cal Mwangi/ })).toHaveTextContent("Credit 6,000.00");
    const eve = within(table).getByRole("row", { name: /Eve Wanjiru/ });
    expect(eve).toHaveTextContent("Left school");
    expect(eve).toHaveTextContent("incl. 50.00 on later terms");
    expect(within(table).getByRole("row", { name: /Total/ })).toHaveTextContent("40,000.005,249.5034,750.5019,850.5048,651.00");
    expect(within(table).getByRole("link", { name: "Payments from Ben Otieno" })).toHaveAttribute("href", "/portal/bursar/payments?student=2&from=2000-01-01"); // all time, not this month
    await expectNoA11yViolations(container);
  });

  it("filters on screen, recomputes the totals, and keeps the filters in the URL", async () => {
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    await userEvent.selectOptions(screen.getByLabelText("Show"), "arrears");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports/balances?status=arrears", { scroll: false });
    expect(finance.balances).toHaveBeenCalledTimes(1); // filters never refetch
  });

  it("reads filters from the URL", async () => {
    nav.params = new URLSearchParams("term=2&grade=grade-4&status=owing&sort=name");
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    expect(finance.balances).toHaveBeenCalledWith({ term: 2 });
    const names = within(screen.getByRole("table")).getAllByRole("row").slice(1, -1).map((r) => r.querySelector("th a")?.textContent);
    expect(names).toEqual(["Amy Kamau", "Ben Otieno", "Eve Wanjiru"]); // Cal is Grade 7 and in credit
    expect(screen.getByText("Showing 3 of 4 students")).toBeInTheDocument();
    expect(tile("Total owed")).toHaveTextContent("KES 54,651.00"); // 14750.50 + 39750.50 + 150.00
    expect(tile("Credit held")).toHaveTextContent("KES 0.00");
    expect(screen.getByLabelText("Class")).toHaveTextContent("Grade 4 BlueGrade 4 Red");
  });

  it("searches by name or admission number as you type", async () => {
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    await userEvent.type(screen.getByLabelText("Search"), "adm-3");
    expect(screen.getByText("Showing 1 of 4 students")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Cal Mwangi")).toBeInTheDocument();
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports/balances?q=adm-3", { scroll: false });
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Search")).toHaveValue("");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports/balances", { scroll: false });
  });

  it("changing the term reloads that term and drops the class filter", async () => {
    nav.params = new URLSearchParams("class=2");
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    await userEvent.selectOptions(await screen.findByLabelText("Seen from term"), "1");
    expect(nav.replace).toHaveBeenLastCalledWith("/portal/bursar/reports/balances?term=1", { scroll: false });
  });

  it("sends exactly the on-screen filters with the CSV download", async () => {
    nav.params = new URLSearchParams("grade=grade-4&status=owing&q=ben&sort=arrears");
    finance.balancesCsv.mockResolvedValue({ blob: new Blob(["x"]), filename: "b.csv" });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await userEvent.click(await screen.findByRole("button", { name: "Download CSV" }));
    expect(finance.balancesCsv).toHaveBeenCalledWith({ term: 2, grade: "grade-4", school_class: undefined, status: "owing", q: "ben", sort: "arrears" });
  });

  it("gives the admin the same figures with no links into the bursar's pages", async () => {
    render(<BalancesReport base="/portal/admin/finance/balances" linkStudents={false} />);
    await screen.findByRole("table");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(tile("Total owed")).toHaveTextContent("KES 54,651.00");
  });

  it("says what to do when nothing is recorded or nothing matches", async () => {
    finance.balances.mockResolvedValue({ ...REPORT, rows: [] });
    const { unmount } = render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    expect(await screen.findByText("No student has any fees or payments recorded yet.")).toBeInTheDocument();
    unmount();
    finance.balances.mockResolvedValue(REPORT);
    nav.params = new URLSearchParams("q=nobody");
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    expect(await screen.findByText("No student matches these filters.")).toBeInTheDocument();
  });

  it("explains when no terms exist", async () => {
    finance.terms.mockResolvedValue([]);
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    expect(await screen.findByText(/No terms have been set up yet/)).toBeInTheDocument();
  });

  // Critic round 1 regressions.
  it("falls back to the current term when the URL names a term that does not exist (no dead end)", async () => {
    nav.params = new URLSearchParams("term=999");
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    expect(finance.balances).toHaveBeenCalledWith({});
    expect(finance.balances).not.toHaveBeenCalledWith({ term: 999 });
  });

  it("ignores a grade or class from the URL that no student is in, so the dropdowns show what is applied", async () => {
    nav.params = new URLSearchParams("grade=grade-9&class=99999");
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    await screen.findByRole("table");
    expect(screen.getByText("4 students")).toBeInTheDocument();
    expect(screen.getByLabelText("Grade")).toHaveValue("");
    expect(screen.getByLabelText("Class")).toHaveValue("");
  });

  it("explains how the owed total and the table's balance total differ when credit is held", async () => {
    render(<BalancesReport base="/portal/bursar/reports/balances" linkStudents />);
    // 54,651.00 owed - 6,000.00 credit = 48,651.00, the table footer's Balance.
    expect(await screen.findByText(/Total owed KES 54,651.00 minus credit held KES 6,000.00 is KES 48,651.00/)).toBeInTheDocument();
  });
});
