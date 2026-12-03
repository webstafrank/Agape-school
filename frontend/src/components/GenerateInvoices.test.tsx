import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { skipReasons } from "@/content/finance";
import { ApiError, type GenerateInvoicesReport, type SkipReason } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { fee, finance, LUNCH, resetFinanceMock, TERM_2, TUITION } from "@/test/finance";
import { GenerateInvoices } from "./GenerateInvoices";
import { GenerateReport } from "./GenerateReport";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/invoices/generate" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const ALL_REASONS: SkipReason[] = ["inactive", "no_class", "class_not_in_term_year", "no_fee_table", "no_compulsory_fees"];

const REPORT: GenerateInvoicesReport = {
  term: TERM_2.id,
  created: 40,
  already_invoiced: 3,
  skipped: { inactive: 1, no_class: 1, class_not_in_term_year: 1, no_fee_table: 2, no_compulsory_fees: 1 },
  skipped_total: 6,
  created_by_grade: { "grade-4": 25, pp1: 15 },
  skipped_by_grade: {},
  skipped_students: [
    { id: 1, name: "Ina Active", grade: "grade-2", reason: "inactive" },
    { id: 2, name: "Nora Noclass", grade: null, reason: "no_class" },
    { id: 3, name: "Lee Lastyear", grade: "grade-3", reason: "class_not_in_term_year" },
    { id: 4, name: "Faith Nofees", grade: "grade-9", reason: "no_fee_table" },
    { id: 5, name: "Fred Nofees", grade: "grade-9", reason: "no_fee_table" },
    { id: 6, name: "Opal Optional", grade: "grade-8", reason: "no_compulsory_fees" },
  ],
  opt_ins_not_priced: 2,
  invoice_numbers: [],
};

beforeEach(() => {
  resetFinanceMock();
  finance.feeStructures.mockResolvedValue([fee(TUITION, "grade-4", "18500.00"), fee(TUITION, "pp1", "12000.00"), fee(LUNCH, "grade-8", "4500.00")]);
});

describe("GenerateReport", () => {
  it("labels every skip reason in plain words, with the students and what to do", () => {
    render(<GenerateReport report={REPORT} term={TERM_2} />);
    const reasons = screen.getByRole("heading", { name: "Why students were skipped" }).parentElement!;
    for (const r of ALL_REASONS) {
      expect(within(reasons).getByText(skipReasons[r].label)).toBeInTheDocument();
      expect(within(reasons).getByText(skipReasons[r].fix)).toBeInTheDocument();
    }
    expect(within(reasons).getByText(skipReasons.no_fee_table.label).closest("li")).toHaveTextContent("Students: 2");
    const list = screen.getByRole("heading", { name: "Skipped students" }).parentElement!;
    const rows = within(list).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      "Ina ActiveGrade 2Account is deactivated",
      "Nora NoclassNo classNot in a class",
      "Lee LastyearGrade 3Class is not in this term's year",
      "Faith NofeesGrade 9No fee table for this grade and term",
      "Fred NofeesGrade 9No fee table for this grade and term",
      "Opal OptionalGrade 8Fee table has no compulsory items",
    ]);
  });

  it("shows the counts, per-grade numbers, the unpriced opt-in warning and where to go next", () => {
    render(<GenerateReport report={REPORT} term={TERM_2} />);
    const stats = screen.getByText("New invoices").closest("dl")!;
    expect(within(stats).getByText("New invoices").nextElementSibling).toHaveTextContent("40");
    expect(within(stats).getByText("Already invoiced").nextElementSibling).toHaveTextContent("3");
    expect(within(stats).getByText("Skipped").nextElementSibling).toHaveTextContent("6");
    const byGrade = screen.getByRole("heading", { name: "New invoices by grade" }).parentElement!;
    expect(within(byGrade).getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(["PP115", "Grade 425"]);
    expect(screen.getByRole("alert")).toHaveTextContent("2 optional ticks were not billed");
    expect(screen.getByText(/Safe to run again/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See invoices for Term 2 2027" })).toHaveAttribute("href", "/portal/bursar/invoices?term=2");
  });

  it("says plainly when there was nothing new to invoice", () => {
    render(<GenerateReport report={{ ...REPORT, created: 0, skipped: {}, skipped_total: 0, skipped_students: [], created_by_grade: {}, opt_ins_not_priced: 0 }} term={TERM_2} />);
    expect(screen.getByText(/Nothing new to invoice/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<GenerateReport report={REPORT} term={TERM_2} />);
    await expectNoA11yViolations(container);
  });
});

describe("GenerateInvoices", () => {
  it("defaults to the current term, says what is ready and what will happen, and asks before generating", async () => {
    const user = userEvent.setup({ delay: null });
    render(<GenerateInvoices />);
    expect(await screen.findByLabelText("Term")).toHaveValue("2");
    expect(await screen.findByText("2 of 11 grades have fees set.")).toBeInTheDocument();
    expect(screen.getByText(/Not priced yet: PP2, Grade 1, Grade 2, Grade 3, Grade 5, Grade 6, Grade 7, Grade 8, Grade 9/)).toBeInTheDocument();
    expect(screen.getByText(/Running it again is safe: nobody is billed twice/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Generate invoices for Term 2 2027" }));
    expect(finance.generateInvoices).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Generate invoices for Term 2 2027 now?" })).toBeInTheDocument();

    let resolve!: (r: GenerateInvoicesReport) => void;
    finance.generateInvoices.mockReturnValue(new Promise((r) => (resolve = r)));
    await user.dblClick(screen.getByRole("button", { name: "Yes, generate" }));
    expect(finance.generateInvoices).toHaveBeenCalledTimes(1);
    expect(finance.generateInvoices).toHaveBeenCalledWith(TERM_2.id);
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();

    await act(async () => resolve(REPORT));
    expect(screen.getByRole("heading", { name: "Done: Term 2 2027" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Done: Term 2 2027" }).parentElement!.parentElement).toHaveFocus();
    // Running again is offered, and still asks first.
    await user.click(screen.getByRole("button", { name: "Generate again" }));
    expect(screen.getByRole("button", { name: "Yes, generate" })).toBeInTheDocument();
  });

  it("keeps the confirm step open with the reason when generating fails", async () => {
    const user = userEvent.setup({ delay: null });
    finance.generateInvoices.mockRejectedValue(new ApiError(400, { term: ["Invalid pk \"9\" - object does not exist."] }));
    render(<GenerateInvoices />);
    await user.click(await screen.findByRole("button", { name: "Generate invoices for Term 2 2027" }));
    await user.click(screen.getByRole("button", { name: "Yes, generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("object does not exist");
    expect(screen.getByRole("button", { name: "Yes, generate" })).toBeEnabled();
  });
});
