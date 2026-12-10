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

  it("offers the four daily jobs and does not repeat the sidebar", async () => {
    render(<BursarDashboard />);
    const actions = screen.getByRole("region", { name: "What you can do" });
    const tiles = within(actions).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(tiles).toEqual(["Record a payment", "Invoices", "Record an expense", "Payments & expenses"]);
    const hrefs = {
      "Record a payment": "/portal/bursar/payments/new",
      Invoices: "/portal/bursar/invoices",
      "Record an expense": "/portal/bursar/expenses/new",
      "Payments & expenses": "/portal/bursar/reports",
    };
    for (const [name, href] of Object.entries(hrefs)) {
      expect(within(actions).getByRole("link", { name })).toHaveAttribute("href", href);
    }
    // Owner decision (2026-12-10): setup pages live in the setup steps, the rest in the sidebar.
    expect(
      within(actions).queryByRole("link", { name: /Fee items|Term fees|Optional items|Expense categories|Balances|My profile/ }),
    ).not.toBeInTheDocument();
    expect(within(actions).queryByRole("link", { name: /results|Timetable|Post an announcement/i })).not.toBeInTheDocument();
    await screen.findByText("Fees due Friday");
  });

  it("puts Today at a glance above the setup steps, and the setup steps above the daily jobs", async () => {
    render(<BursarDashboard />);
    const today = screen.getByRole("region", { name: "Today at a glance" });
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    const actions = screen.getByRole("region", { name: "What you can do" });
    expect(today.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(steps.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await screen.findByText("Fees due Friday");
  });

  it("features Record a payment only once the term is fully set up", async () => {
    finance.setupStatus.mockResolvedValue(
      setupStatus({ grades_priced: ["grade-4"], grades_with_students: ["grade-4"], open_invoices: 3, students_to_invoice: 0 }),
    );
    render(<BursarDashboard />);
    const tile = screen.getByRole("link", { name: "Record a payment" }).closest("li")!;
    expect(tile.className).not.toContain("bg-primary-800"); // not while setup is loading
    await vi.waitFor(() => expect(tile.className).toContain("bg-primary-800"));
  });

  it("does not feature Record a payment while setup still has a next step", async () => {
    finance.setupStatus.mockResolvedValue(setupStatus({ active_items: 0 }));
    render(<BursarDashboard />);
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    await within(steps).findByText("Progress for Term 2 2027");
    const tile = screen.getByRole("link", { name: "Record a payment" }).closest("li")!;
    expect(tile.className).not.toContain("bg-primary-800");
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
    // The next step carries its live status.
    expect(generate).toHaveTextContent("Not generated yet. 3 students to bill");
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

  it("shows today's takings and receipt count at a glance, linked to Payments", async () => {
    finance.payments.mockResolvedValue([payment({ id: 1, amount: "0.10" }), payment({ id: 2, amount: "18500.20" })]);
    render(<BursarDashboard />);
    const today = screen.getByRole("region", { name: "Today at a glance" });
    const stat = within(today).getByRole("link", { name: /Received today/ });
    expect(stat).toHaveAttribute("href", "/portal/bursar/payments");
    expect(await within(stat).findByText("KES 18,500.30")).toBeInTheDocument();
    expect(within(stat).getByText("2 receipts today")).toBeInTheDocument();
    // Today's open payments only: one request, void ones left out by the server.
    expect(finance.payments).toHaveBeenCalledTimes(1);
    const [filters] = finance.payments.mock.calls[0];
    expect(filters.voided).toBe(false);
    expect(filters.date_from).toBe(filters.date_to);
  });

  it("shows this month's spending and receipts to chase at a glance, linked to Expenses", async () => {
    finance.expenseSummary.mockResolvedValue(
      expenseSummary({ count: 5, open_count: 4, open_total: "0.30", voided_count: 1, missing_receipt_count: 2, missing_receipt_total: "0.10" }),
    );
    render(<BursarDashboard />);
    const stat = screen.getByRole("link", { name: /Spent this month/ });
    expect(stat).toHaveAttribute("href", "/portal/bursar/expenses");
    // Summed by the server as Decimal; shown exactly, never via a float.
    expect(await within(stat).findByText("KES 0.30")).toBeInTheDocument();
    expect(within(stat).getByText("2 receipts to chase this month")).toBeInTheDocument();
    // One summary request for this month (1st to today); no expense list, no category request.
    expect(finance.expenseSummary).toHaveBeenCalledTimes(1);
    const [filters] = finance.expenseSummary.mock.calls[0];
    expect(filters.date_from).toBe(`${filters.date_to.slice(0, 8)}01`);
    expect(finance.expenses).not.toHaveBeenCalled();
    expect(finance.expenseCategories).not.toHaveBeenCalled();
  });

  it("says when nothing needs chasing", async () => {
    finance.expenseSummary.mockResolvedValue(expenseSummary({ count: 2, open_count: 2, open_total: "500.00", missing_receipt_count: 0 }));
    render(<BursarDashboard />);
    const stat = screen.getByRole("link", { name: /Spent this month/ });
    expect(await within(stat).findByText("No receipts to chase this month")).toBeInTheDocument();
  });

  it("says no expenses were recorded when nothing was spent this month", async () => {
    render(<BursarDashboard />);
    const stat = screen.getByRole("link", { name: /Spent this month/ });
    expect(await within(stat).findByText("No expenses recorded this month")).toBeInTheDocument();
    expect(within(stat).queryByText(/receipts to chase/)).not.toBeInTheDocument();
  });

  it("counts this term's open invoices at a glance, linked to Invoices", async () => {
    finance.setupStatus.mockResolvedValue(setupStatus({ grades_priced: ["grade-4"], open_invoices: 2 }));
    render(<BursarDashboard />);
    const today = screen.getByRole("region", { name: "Today at a glance" });
    const stat = within(today).getByRole("link", { name: /Open invoices/ });
    expect(stat).toHaveAttribute("href", "/portal/bursar/invoices");
    expect(await within(stat).findByText("2")).toBeInTheDocument();
    expect(within(stat).getByText("Term 2 2027")).toBeInTheDocument();
  });

  it("shows a missing phone number in the welcome card (the profile page is in the sidebar, not a tile)", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...PROFILE, details: { staff_number: "", phone: "" } });
    render(<BursarDashboard />);
    const summary = screen.getByRole("region", { name: "Your details" });
    await within(summary).findByText("Finance office");
    expect(within(summary).getByText("Phone:", { selector: "dt" }).nextElementSibling).toHaveTextContent("Not recorded");
    expect(within(summary).getByRole("link", { name: /My profile/ })).toHaveAttribute("href", "/portal/bursar/profile");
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
    const card = screen.getByRole("region", { name: "Latest announcements" });
    expect(await within(card).findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(await screen.findByText("Finance office")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Record a payment" })).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<BursarDashboard />);
    await screen.findByText("Fees due Friday");
    await expectNoA11yViolations(container);
  });
});
