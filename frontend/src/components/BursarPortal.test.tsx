import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SchoolProfile, User } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { expenseSummary, finance, payment, resetFinanceMock, setupStatus } from "@/test/finance";
import { BursarDashboard } from "./BursarDashboard";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar", useRouter: () => ({ replace: vi.fn() }) }));

const bursar: User = { id: 5, username: "BURSAR-1", first_name: "Bursara", last_name: "Example", email: "", role: "bursar" };
vi.mock("./PortalShell", () => ({ usePortalUser: () => bursar }));

const api = vi.hoisted(() => ({ getSchoolProfile: vi.fn(), getAnnouncements: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
  financeApi: (await import("@/test/finance")).finance,
}));

const PROFILE: SchoolProfile = {
  id: 5, username: "BURSAR-1", name: "Bursara Example", role: "bursar", email: "bursar@example.invalid",
  details: { staff_number: "EMP-0007", phone: "0700 000 007" },
};

beforeEach(() => {
  resetFinanceMock();
  api.getSchoolProfile.mockReset();
  api.getSchoolProfile.mockResolvedValue(PROFILE);
  api.getAnnouncements.mockReset();
  api.getAnnouncements.mockResolvedValue([
    { id: 2, title: "Fees due Friday", body: "", school_class: null, class_name: null, author_name: "Office", is_mine: false,
      published_at: "2026-11-19T07:00:00Z", updated_at: "2026-11-19T07:00:00Z" },
  ]);
});

describe("BursarDashboard", () => {
  it("greets the bursar in the bursar portal, never as a student or teacher", async () => {
    render(<BursarDashboard />);
    expect(screen.getByText("Bursar portal")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Welcome, Bursara" })).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Your details" });
    expect(await within(summary).findByText("Finance office")).toBeInTheDocument();
    expect(within(summary).getByText("Staff number:", { selector: "dt" }).nextElementSibling).toHaveTextContent("EMP-0007");
    expect(within(summary).getByText("Phone:", { selector: "dt" }).nextElementSibling).toHaveTextContent("0700 000 007");
    expect(within(summary).getByText("Staff ID")).toBeInTheDocument();
    expect(within(summary).getByRole("link", { name: /My profile/ })).toHaveAttribute("href", "/portal/bursar/profile");
    expect(screen.queryByText(/Admission no\.|Not placed in a class|Class teacher/)).not.toBeInTheDocument();
  });

  it("offers only what a bursar can do today, with live hints", async () => {
    render(<BursarDashboard />);
    const actions = screen.getByRole("region", { name: "What you can do" });
    const tiles = within(actions).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(tiles).toEqual([
      "Fee items", "Term fees", "Optional items", "Generate invoices", "Invoices", "Record a payment", "Payments",
      "Record an expense", "Expenses", "Expense categories",
      "Payments & expenses", "Balances & arrears",
      "Announcements", "My profile & password",
    ]);
    const hrefs = {
      "Fee items": "/portal/bursar/fee-items",
      "Term fees": "/portal/bursar/fees",
      "Optional items": "/portal/bursar/opt-ins",
      "Generate invoices": "/portal/bursar/invoices/generate",
      Invoices: "/portal/bursar/invoices",
      "Record a payment": "/portal/bursar/payments/new",
      Payments: "/portal/bursar/payments",
      "Record an expense": "/portal/bursar/expenses/new",
      Expenses: "/portal/bursar/expenses",
      "Expense categories": "/portal/bursar/expenses/categories",
      "Payments & expenses": "/portal/bursar/reports",
      "Balances & arrears": "/portal/bursar/reports/balances",
      Announcements: "/portal/bursar/announcements",
      "My profile & password": "/portal/bursar/profile",
    };
    for (const [name, href] of Object.entries(hrefs)) {
      expect(within(actions).getByRole("link", { name })).toHaveAttribute("href", href);
    }
    expect(within(actions).queryByRole("link", { name: /results|Timetable|Post an announcement/i })).not.toBeInTheDocument();
    expect(await within(actions).findByText("Staff ID BURSAR-1")).toBeInTheDocument();
  });

  it("shows the term's setup steps and points at the next one", async () => {
    // Items exist, the only grade with students is priced, nothing invoiced yet: next is Generate.
    finance.setupStatus.mockResolvedValue(
      setupStatus({ grades_priced: ["grade-4"], grades_with_students: ["grade-4"], students_to_invoice: 3 }),
    );
    render(<BursarDashboard />);
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    expect(await within(steps).findByText("Progress for Term 2 2027")).toBeInTheDocument();
    const generate = within(steps).getByRole("link", { name: /Generate invoices/ });
    expect(generate).toHaveAttribute("href", "/portal/bursar/invoices/generate");
    expect(within(generate).getByText("Next step")).toBeInTheDocument();
    const fees = within(steps).getByRole("link", { name: /Term fees/ });
    expect(fees).toHaveTextContent("1 of 1 grades with students priced");
    expect(fees).toHaveTextContent("Done");
    expect(within(steps).getByRole("link", { name: /Fee items/ })).toHaveTextContent("Done");
    // The tile for the next step carries a live hint.
    const tile = screen.getByRole("link", { name: "Generate invoices" }).closest("li")!;
    expect(within(tile).getByText("Not generated yet. 3 students to bill")).toBeInTheDocument();
    // One count-only request for the whole strip, not the fee table or invoice list.
    expect(finance.setupStatus).toHaveBeenCalledWith(2);
    expect(finance.feeStructures).not.toHaveBeenCalled();
    expect(finance.invoices).not.toHaveBeenCalled();
    expect(finance.feeOptions).not.toHaveBeenCalled();
  });

  it("never calls a partial term setup done", async () => {
    // Two of three grades with students are priced and invoiced; Grade 7 has students but no fees.
    finance.setupStatus.mockResolvedValue(
      setupStatus({
        grades_priced: ["grade-4", "grade-5"],
        grades_with_students: ["grade-4", "grade-5", "grade-7"],
        open_invoices: 24,
        students_to_invoice: 0,
      }),
    );
    render(<BursarDashboard />);
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    const fees = await within(steps).findByRole("link", { name: /Term fees/ });
    expect(await within(fees).findByText("2 of 3 grades with students priced")).toBeInTheDocument();
    expect(within(fees).queryByText("Done")).not.toBeInTheDocument();
    expect(within(fees).getByText("Next step")).toBeInTheDocument();
    expect(within(steps).getByRole("link", { name: /Generate invoices/ })).toHaveTextContent("Done");
  });

  it("does not mark Generate done while billable students are still waiting", async () => {
    finance.setupStatus.mockResolvedValue(
      setupStatus({ grades_priced: ["grade-4"], grades_with_students: ["grade-4"], open_invoices: 20, students_to_invoice: 4 }),
    );
    render(<BursarDashboard />);
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    const generate = await within(steps).findByRole("link", { name: /Generate invoices/ });
    expect(await within(generate).findByText("20 invoices issued, 4 students still to bill")).toBeInTheDocument();
    expect(within(generate).queryByText("Done")).not.toBeInTheDocument();
    expect(within(generate).getByText("Next step")).toBeInTheDocument();
  });

  it("shows today's receipts and takings on the payment tiles", async () => {
    finance.payments.mockResolvedValue([payment({ id: 1, amount: "0.10" }), payment({ id: 2, amount: "18500.20" })]);
    render(<BursarDashboard />);
    const record = screen.getByRole("link", { name: "Record a payment" }).closest("li")!;
    expect(await within(record).findByText("2 receipts today")).toBeInTheDocument();
    const list = screen.getByRole("link", { name: "Payments" }).closest("li")!;
    expect(within(list).getByText("KES 18,500.30 received today")).toBeInTheDocument();
    // Today's open payments only: one request, void ones left out by the server.
    expect(finance.payments).toHaveBeenCalledTimes(1);
    const [filters] = finance.payments.mock.calls[0];
    expect(filters.voided).toBe(false);
    expect(filters.date_from).toBe(filters.date_to);
  });

  it("shows this month's spending, receipts to chase and active categories on the money-out tiles", async () => {
    finance.expenseSummary.mockResolvedValue(
      expenseSummary({ count: 5, open_count: 4, open_total: "0.30", voided_count: 1, missing_receipt_count: 2, missing_receipt_total: "0.10" }),
    );
    render(<BursarDashboard />);
    const record = screen.getByRole("link", { name: "Record an expense" }).closest("li")!;
    // Summed by the server as Decimal; shown exactly, never via a float.
    expect(await within(record).findByText("KES 0.30 spent this month")).toBeInTheDocument();
    const list = screen.getByRole("link", { name: "Expenses" }).closest("li")!;
    expect(within(list).getByText("2 receipts to chase this month")).toBeInTheDocument();
    const cats = screen.getByRole("link", { name: "Expense categories" }).closest("li")!;
    expect(await within(cats).findByText("3 active categories")).toBeInTheDocument();
    // One summary request for this month (1st to today), and the active categories only.
    expect(finance.expenseSummary).toHaveBeenCalledTimes(1);
    const [filters] = finance.expenseSummary.mock.calls[0];
    expect(filters.date_from).toBe(`${filters.date_to.slice(0, 8)}01`);
    expect(finance.expenses).not.toHaveBeenCalled();
    expect(finance.expenseCategories).toHaveBeenCalledWith();
  });

  it("says when nothing needs chasing", async () => {
    render(<BursarDashboard />);
    const list = screen.getByRole("link", { name: "Expenses" }).closest("li")!;
    expect(await within(list).findByText("No receipts to chase this month")).toBeInTheDocument();
  });

  it("counts this term's open invoices on the Invoices tile", async () => {
    finance.setupStatus.mockResolvedValue(setupStatus({ grades_priced: ["grade-4"], open_invoices: 2 }));
    render(<BursarDashboard />);
    const tile = screen.getByRole("link", { name: "Invoices" }).closest("li")!;
    expect(await within(tile).findByText("Term 2 2027: 2 open invoices")).toBeInTheDocument();
  });

  it("nudges a bursar with no phone on file to add one", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...PROFILE, details: { staff_number: "", phone: "" } });
    render(<BursarDashboard />);
    const profile = screen.getByRole("link", { name: "My profile & password" }).closest("li")!;
    expect(await within(profile).findByText("Add your phone number")).toBeInTheDocument();
  });

  it("shows school-wide announcements and links to the full list", async () => {
    render(<BursarDashboard />);
    const card = screen.getByRole("region", { name: "Latest announcements" });
    expect(await within(card).findByText("Fees due Friday")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /announcements/i })).toHaveAttribute("href", "/portal/bursar/announcements");
  });

  it("keeps working when announcements fail to load", async () => {
    api.getAnnouncements.mockRejectedValue(new TypeError("fetch failed"));
    render(<BursarDashboard />);
    const actions = screen.getByRole("region", { name: "What you can do" });
    const tile = within(actions).getByRole("link", { name: "Announcements" }).closest("li")!;
    expect(await within(tile).findByText("Couldn't load")).toBeInTheDocument();
    expect(await screen.findByText("Finance office")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<BursarDashboard />);
    await screen.findByText("Fees due Friday");
    await expectNoA11yViolations(container);
  });
});
