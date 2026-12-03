import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { hasUnsavedWork } from "@/lib/leaveGuard";
import { expectNoA11yViolations } from "@/test/axe";
import { ACTIVITY, fee, finance, ITEMS, LUNCH, resetFinanceMock, TERM_2, TUITION } from "@/test/finance";
import { FeeGrid } from "./FeeGrid";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const LOCK_TEXT = "Invoiced: fees locked. Void this grade's invoices to change them, or add an adjustment on one invoice.";
const box = (item: string, grade: string) => screen.getByRole("textbox", { name: `${item} for ${grade}` }) as HTMLInputElement;
const status = () => screen.getByRole("status");

function setup(structures = [fee(TUITION, "grade-4", "18500.00"), fee(LUNCH, "grade-4", "4500.00")]) {
  const onSaved = vi.fn();
  const user = userEvent.setup();
  render(<FeeGrid term={TERM_2} items={ITEMS} structures={structures} onSaved={onSaved} />);
  return { user, onSaved, structures };
}

beforeEach(() => {
  resetFinanceMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FeeGrid", () => {
  it("shows items down the side, every grade across the top, and per-grade totals", () => {
    setup([fee(TUITION, "grade-4", "18500.00"), fee(ACTIVITY, "grade-4", "1500.50"), fee(LUNCH, "grade-4", "4500.00")]);
    const table = screen.getByRole("table", { name: "Fees for Term 2 2027" });
    const headerRow = within(table).getAllByRole("row")[0];
    const headers = within(headerRow).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Fee item", "PP1", "PP2", ...Array.from({ length: 9 }, (_, i) => `Grade ${i + 1}`)]);
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual(
      expect.arrayContaining(["Tuition", "Activity", "Lunch", "Transport"]),
    );
    expect(box("Tuition", "Grade 4")).toHaveValue("18,500");
    expect(box("Activity", "Grade 4")).toHaveValue("1,500.50");
    expect(box("Tuition", "PP1")).toHaveValue("");
    // Compulsory total only; optional prices are shown apart.
    const totalRow = within(table).getByRole("rowheader", { name: /^Every student pays/ }).closest("tr")!;
    expect(totalRow).toHaveTextContent("KES 20,000.50");
    expect(totalRow).not.toHaveTextContent("KES 24,500.50");
    const optionalRow = within(table).getByRole("rowheader", { name: "Optional items, if all are taken" }).closest("tr")!;
    expect(optionalRow).toHaveTextContent("+ KES 4,500.00");
    expect(status()).toHaveTextContent("No unsaved changes.");
  });

  it("totals move as you type, in exact cents", async () => {
    const { user } = setup();
    await user.clear(box("Tuition", "Grade 4"));
    await user.type(box("Tuition", "Grade 4"), "0.10");
    await user.type(box("Activity", "Grade 4"), "0.20");
    const totalRow = screen.getByRole("rowheader", { name: /^Every student pays/ }).closest("tr")!;
    expect(totalRow).toHaveTextContent("KES 0.30");
  });

  it("keeps a locked grade read-only, with the lock and the reason on screen", async () => {
    const { user } = setup([fee(TUITION, "grade-4", "18500.00", { locked: true }), fee(TUITION, "grade-5", "19000.00")]);
    const locked = box("Tuition", "Grade 4");
    expect(locked).toHaveAttribute("readonly");
    expect(locked).toHaveAttribute("aria-readonly", "true");
    expect(box("Lunch", "Grade 4")).toHaveAttribute("readonly");
    expect(box("Tuition", "Grade 5")).not.toHaveAttribute("readonly");
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Locked: Grade 4.");
    expect(note).toHaveTextContent(LOCK_TEXT);
    expect(locked.getAttribute("aria-describedby")).toContain(note.id);
    await user.type(locked, "5");
    expect(locked).toHaveValue("18,500");
    expect(status()).toHaveTextContent("No unsaved changes.");
  });

  it("saves only what changed: create, update and delete by cell", async () => {
    const { user, onSaved, structures } = setup();
    const [t4, l4] = structures;
    finance.updateFeeStructure.mockResolvedValue({ ...t4, amount: "19000.00" });
    finance.deleteFeeStructure.mockResolvedValue(null);
    finance.createFeeStructure.mockImplementation(async (d) => fee(TUITION, d.grade, d.amount));

    await user.clear(box("Tuition", "Grade 4"));
    await user.type(box("Tuition", "Grade 4"), "19,000");
    await user.clear(box("Lunch", "Grade 4"));
    await user.type(box("Tuition", "Grade 5"), "20000.5");
    expect(screen.getByText("Will be removed")).toBeInTheDocument();
    expect(status()).toHaveTextContent("3 unsaved changes.");
    expect(hasUnsavedWork()).toBe(true);

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(status()).toHaveTextContent("Saved 3 changes."));
    expect(finance.updateFeeStructure).toHaveBeenCalledWith(t4.id, "19000.00");
    expect(finance.deleteFeeStructure).toHaveBeenCalledWith(l4.id);
    expect(finance.createFeeStructure).toHaveBeenCalledWith({ term: 2, grade: "grade-5", fee_item: TUITION.id, amount: "20000.50" });
    expect(box("Tuition", "Grade 5")).toHaveValue("20,000.50");
    expect(box("Lunch", "Grade 4")).toHaveValue("");
    expect(onSaved).toHaveBeenCalled();
    expect(hasUnsavedWork()).toBe(false);
  });

  it("a partial failure keeps the cells that did not save, with the reason beside them", async () => {
    const { user, structures } = setup();
    finance.updateFeeStructure.mockResolvedValue({ ...structures[0], amount: "19000.00" });
    finance.createFeeStructure.mockRejectedValue(new ApiError(400, { amount: ["Ensure this value is greater than or equal to 0.01."] }));

    await user.clear(box("Tuition", "Grade 4"));
    await user.type(box("Tuition", "Grade 4"), "19000");
    await user.type(box("Tuition", "Grade 6"), "21000");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(status()).toHaveTextContent("Saved 1 change. 1 change didn't save"));
    const failed = box("Tuition", "Grade 6");
    expect(failed).toHaveValue("21000");
    expect(failed).toHaveAttribute("aria-invalid", "true");
    expect(failed).toHaveAccessibleDescription(/greater than or equal to 0\.01/);
    expect(box("Tuition", "Grade 4")).toHaveValue("19,000");
    expect(box("Tuition", "Grade 4")).not.toHaveAttribute("aria-invalid");
    expect(hasUnsavedWork()).toBe(true);

    // Saving again sends only the one that failed.
    finance.updateFeeStructure.mockClear();
    finance.createFeeStructure.mockResolvedValue(fee(TUITION, "grade-6", "21000.00"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(status()).toHaveTextContent("Saved 1 change."));
    expect(finance.updateFeeStructure).not.toHaveBeenCalled();
    expect(finance.createFeeStructure).toHaveBeenLastCalledWith({ term: 2, grade: "grade-6", fee_item: TUITION.id, amount: "21000.00" });
  });

  it("puts a lock refusal next to the grade and turns that grade read-only", async () => {
    const { user, structures } = setup();
    const lockMsg = "The Grade 4 fee table for Term 2 2027 is locked because invoices have been issued.";
    finance.updateFeeStructure.mockRejectedValue(new ApiError(400, { grade: [lockMsg] }));
    finance.feeStructures.mockResolvedValue(structures.map((s) => ({ ...s, locked: true })));

    await user.clear(box("Tuition", "Grade 4"));
    await user.type(box("Tuition", "Grade 4"), "19000");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.getByRole("columnheader", { name: /Grade 4/ })).toHaveTextContent(lockMsg));
    expect(finance.feeStructures).toHaveBeenCalledWith({ term: 2 });
    expect(box("Tuition", "Grade 4")).toHaveAttribute("readonly");
    expect(box("Tuition", "Grade 4")).toHaveValue("18,500");
    expect(screen.getByRole("note")).toHaveTextContent(LOCK_TEXT);
  });

  it("refuses to save bad amounts and says why, next to the cell", async () => {
    const { user } = setup();
    await user.type(box("Tuition", "Grade 7"), "-300");
    await user.type(box("Lunch", "Grade 7"), "12.345");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(status()).toHaveTextContent("Fix 2 amounts before saving.");
    expect(box("Tuition", "Grade 7")).toHaveAccessibleDescription(/Type an amount in shillings/);
    expect(box("Lunch", "Grade 7")).toHaveAccessibleDescription(/at most 2 decimal places/);
    expect(box("Tuition", "Grade 7")).toHaveFocus();
    expect(finance.createFeeStructure).not.toHaveBeenCalled();
  });

  it("sends nothing twice on a double click", async () => {
    const { user } = setup();
    let resolve!: (v: unknown) => void;
    finance.createFeeStructure.mockReturnValue(new Promise((r) => (resolve = r)));
    await user.type(box("Tuition", "Grade 8"), "5000");
    const save = screen.getByRole("button", { name: "Save changes" });
    await user.dblClick(save);
    expect(finance.createFeeStructure).toHaveBeenCalledTimes(1);
    await act(async () => resolve(fee(TUITION, "grade-8", "5000.00")));
  });

  it("Enter moves down the grade's column; Esc puts a cell back", async () => {
    const { user } = setup();
    box("Tuition", "Grade 4").focus();
    await user.keyboard("{Enter}");
    expect(box("Activity", "Grade 4")).toHaveFocus();
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(box("Tuition", "Grade 4")).toHaveFocus();
    await user.keyboard("99{Escape}");
    expect(box("Tuition", "Grade 4")).toHaveValue("18,500");
  });

  it("on a phone, shows one card per grade instead of the wide table", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    setup([fee(TUITION, "grade-4", "18500.00", { locked: true })]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: "Fees for Term 2 2027" })).getAllByRole("listitem");
    expect(cards).toHaveLength(11);
    const g4 = cards[5];
    expect(within(g4).getByRole("heading", { name: /Grade 4/ })).toBeInTheDocument();
    expect(g4).toHaveTextContent(LOCK_TEXT);
    expect(within(g4).getByRole("textbox", { name: "Tuition for Grade 4" })).toHaveAttribute("readonly");
    expect(g4).toHaveTextContent("KES 18,500.00");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<FeeGrid term={TERM_2} items={ITEMS} structures={[fee(TUITION, "grade-4", "18500.00", { locked: true })]} />);
    await expectNoA11yViolations(container);
  });
});
