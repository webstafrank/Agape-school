import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type FeeStructure } from "@/lib/api";
import { hasUnsavedWork } from "@/lib/leaveGuard";
import { expectNoA11yViolations } from "@/test/axe";
import { ACTIVITY, fee, finance, ITEMS, LUNCH, resetFinanceMock, TERM_2, TUITION } from "@/test/finance";
import { FeeGrid } from "./FeeGrid";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

// Typing goes through fireEvent (one change per cell, no per-keystroke timers), so these
// tests take the same time on a busy machine as on an idle one. userEvent is used only
// where real key handling is the point, and with delay: null (no timers between keys).

const LOCK_TEXT = "Invoiced: fees locked. Void this grade's invoices to change them, or add an adjustment on one invoice.";
// Cells are found by their aria-label on <input> only. A label lookup is a cheap attribute
// match; getByRole with a name computes the accessible name of every element in a
// 44-cell grid, which is what made these tests slow (and time out) on a loaded machine.
// Locked cells are <span> text, so `selector: "input"` also proves a cell is still a box.
const box = (item: string, grade: string) => screen.getByLabelText(`${item} for ${grade}`, { selector: "input" }) as HTMLInputElement;
const noBox = (item: string, grade: string) => screen.queryByLabelText(`${item} for ${grade}`, { selector: "input" });
const type = (el: HTMLElement, value: string) => {
  fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
};
const status = () => screen.getByRole("status");
const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  });
};

function setup(structures: FeeStructure[] = [fee(TUITION, "grade-4", "18500.00"), fee(LUNCH, "grade-4", "4500.00")]) {
  const onSaved = vi.fn();
  const view = render(<FeeGrid term={TERM_2} items={ITEMS} structures={structures} onSaved={onSaved} />);
  return { onSaved, structures, ...view };
}

beforeEach(() => resetFinanceMock());
afterEach(() => vi.unstubAllGlobals());

describe("FeeGrid", () => {
  it("shows items down the side, every grade across the top, and per-grade totals", () => {
    setup([fee(TUITION, "grade-4", "18500.00"), fee(ACTIVITY, "grade-4", "1500.50"), fee(LUNCH, "grade-4", "4500.00")]);
    const table = screen.getByRole("table", { name: "Fees for Term 2 2027" });
    const headers = within(within(table).getAllByRole("row")[0]).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Fee item", "PP1", "PP2", ...Array.from({ length: 9 }, (_, i) => `Grade ${i + 1}`)]);
    expect(box("Tuition", "Grade 4")).toHaveValue("18,500");
    expect(box("Activity", "Grade 4")).toHaveValue("1,500.50");
    expect(box("Tuition", "PP1")).toHaveValue("");
    // Compulsory total only; optional prices are a separate row.
    const totalRow = within(table).getByRole("rowheader", { name: /^Every student pays/ }).closest("tr")!;
    expect(totalRow).toHaveTextContent("KES 20,000.50");
    expect(totalRow).not.toHaveTextContent("KES 24,500.50");
    const optionalRow = within(table).getByRole("rowheader", { name: "Optional items, if all are taken" }).closest("tr")!;
    expect(optionalRow).toHaveTextContent("+ KES 4,500.00");
    // The totals rows stay pinned to the bottom of the scrolling table.
    expect(within(totalRow).getAllByRole("cell")[0]).toHaveClass("sticky", "bottom-10");
    expect(within(optionalRow).getAllByRole("cell")[0]).toHaveClass("sticky", "bottom-0");
    expect(status()).toHaveTextContent("No unsaved changes.");
  });

  it("totals move as you type, in exact cents", () => {
    setup();
    type(box("Tuition", "Grade 4"), "0.10");
    type(box("Activity", "Grade 4"), "0.20");
    expect(screen.getByRole("rowheader", { name: /^Every student pays/ }).closest("tr")).toHaveTextContent("KES 0.30");
  });

  it("shows a locked grade as plain text, never as a box, with the lock and its reason", () => {
    setup([fee(TUITION, "grade-4", "18500.00", { locked: true }), fee(TUITION, "grade-5", "19000.00")]);
    expect(noBox("Tuition", "Grade 4")).not.toBeInTheDocument();
    expect(noBox("Lunch", "Grade 4")).not.toBeInTheDocument();
    expect(screen.getByText("Tuition for Grade 4:", { exact: false }).parentElement).toHaveTextContent("Tuition for Grade 4: 18,500 (Locked)");
    expect(screen.getByText("Lunch for Grade 4:", { exact: false }).parentElement).toHaveTextContent("Lunch for Grade 4: · no fee (Locked)");
    expect(box("Tuition", "Grade 5")).toBeInTheDocument();
    // The grade's own header carries the lock and the full reason; the banner repeats it.
    const header = screen.getByRole("columnheader", { name: /^Grade 4/ });
    expect(header).toHaveTextContent("Locked");
    expect(header).toHaveTextContent(LOCK_TEXT);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Locked: Grade 4.");
    expect(note).toHaveTextContent(LOCK_TEXT);
  });

  it("saves only what changed: create, update and delete by cell", async () => {
    const { onSaved, structures } = setup();
    const [t4, l4] = structures;
    finance.updateFeeStructure.mockResolvedValue({ ...t4, amount: "19000.00" });
    finance.deleteFeeStructure.mockResolvedValue(null);
    finance.createFeeStructure.mockImplementation(async (d) => fee(TUITION, d.grade, d.amount));

    type(box("Tuition", "Grade 4"), "19,000");
    type(box("Lunch", "Grade 4"), "");
    type(box("Tuition", "Grade 5"), "20000.5");
    expect(screen.getByText("Will be removed")).toBeInTheDocument();
    expect(status()).toHaveTextContent("3 unsaved changes.");
    expect(hasUnsavedWork()).toBe(true);

    await save();
    expect(status()).toHaveTextContent("Saved 3 changes.");
    expect(finance.updateFeeStructure).toHaveBeenCalledWith(t4.id, "19000.00");
    expect(finance.deleteFeeStructure).toHaveBeenCalledWith(l4.id);
    expect(finance.createFeeStructure).toHaveBeenCalledWith({ term: 2, grade: "grade-5", fee_item: TUITION.id, amount: "20000.50" });
    expect(box("Tuition", "Grade 5")).toHaveValue("20,000.50");
    expect(box("Lunch", "Grade 4")).toHaveValue("");
    expect(onSaved).toHaveBeenCalled();
    expect(hasUnsavedWork()).toBe(false);
  });

  it("a partial failure keeps the cells that did not save, with the reason beside them", async () => {
    const { structures } = setup();
    finance.updateFeeStructure.mockResolvedValue({ ...structures[0], amount: "19000.00" });
    finance.createFeeStructure.mockRejectedValue(new ApiError(400, { amount: ["Ensure this value is greater than or equal to 0.01."] }));

    type(box("Tuition", "Grade 4"), "19000");
    type(box("Tuition", "Grade 6"), "21000");
    await save();

    expect(status()).toHaveTextContent("Saved 1 change. 1 change didn't save");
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
    await save();
    expect(status()).toHaveTextContent("Saved 1 change.");
    expect(finance.updateFeeStructure).not.toHaveBeenCalled();
    expect(finance.createFeeStructure).toHaveBeenLastCalledWith({ term: 2, grade: "grade-6", fee_item: TUITION.id, amount: "21000.00" });
  });

  it("puts a lock refusal next to the grade and turns that grade into text", async () => {
    const { structures } = setup();
    const lockMsg = "The Grade 4 fee table for Term 2 2027 is locked because invoices have been issued.";
    finance.updateFeeStructure.mockRejectedValue(new ApiError(400, { grade: [lockMsg] }));
    finance.feeStructures.mockResolvedValue(structures.map((s) => ({ ...s, locked: true })));

    type(box("Tuition", "Grade 4"), "19000");
    await save();

    expect(screen.getByRole("columnheader", { name: /^Grade 4/ })).toHaveTextContent(lockMsg);
    expect(finance.feeStructures).toHaveBeenCalledWith({ term: 2 });
    expect(noBox("Tuition", "Grade 4")).not.toBeInTheDocument();
    expect(screen.getByText("Tuition for Grade 4:", { exact: false }).parentElement).toHaveTextContent("18,500");
    expect(screen.getByRole("note")).toHaveTextContent(LOCK_TEXT);
  });

  it("refuses to save bad amounts and says why, next to the cell", async () => {
    setup();
    type(box("Tuition", "Grade 7"), "-300");
    type(box("Lunch", "Grade 7"), "12.345");
    await save();
    expect(status()).toHaveTextContent("Fix 2 amounts before saving.");
    expect(box("Tuition", "Grade 7")).toHaveAccessibleDescription(/must be more than 0/);
    expect(box("Lunch", "Grade 7")).toHaveAccessibleDescription(/at most 2 decimal places/);
    expect(box("Tuition", "Grade 7")).toHaveFocus();
    expect(finance.createFeeStructure).not.toHaveBeenCalled();
  });

  it("sends nothing twice on a double click", async () => {
    setup();
    let resolve!: (v: unknown) => void;
    finance.createFeeStructure.mockReturnValue(new Promise((r) => (resolve = r)));
    type(box("Tuition", "Grade 8"), "5000");
    const button = screen.getByRole("button", { name: "Save changes" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(finance.createFeeStructure).toHaveBeenCalledTimes(1);
    await act(async () => resolve(fee(TUITION, "grade-8", "5000.00")));
  });

  it("moves with Enter and all four arrows, skipping locked grades; Esc puts a cell back", async () => {
    const user = userEvent.setup({ delay: null });
    setup([fee(TUITION, "grade-4", "18500.00", { locked: true }), fee(TUITION, "grade-3", "17000.00")]);
    box("Tuition", "Grade 3").focus();
    await user.keyboard("{Enter}");
    expect(box("Activity", "Grade 3")).toHaveFocus();
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(box("Tuition", "Grade 3")).toHaveFocus();
    // Grade 4 is locked text, so Right goes straight to Grade 5 (the whole value is selected on focus).
    await user.keyboard("{ArrowRight}");
    expect(box("Tuition", "Grade 5")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(box("Tuition", "Grade 3")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(box("Activity", "Grade 3")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(box("Tuition", "Grade 3")).toHaveFocus();
    // With the caret inside the text, Left/Right move the caret, not the focus.
    const el = box("Tuition", "Grade 3");
    el.setSelectionRange(2, 2);
    await user.keyboard("{ArrowRight}");
    expect(el).toHaveFocus();
    type(el, "99");
    el.focus();
    await user.keyboard("{Escape}");
    expect(box("Tuition", "Grade 3")).toHaveValue("17,000");
  });

  it("on a phone, shows one card per grade: grades to edit first, locked grades folded after", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    setup([fee(TUITION, "grade-4", "18500.00", { locked: true })]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    // The 10 editable grades, in school order, with Grade 4 taken out.
    const open = within(screen.getByRole("list", { name: "Fees for Term 2 2027" })).getAllByRole("listitem");
    expect(open).toHaveLength(10);
    expect(within(open[5]).getByRole("textbox", { name: "Tuition for Grade 5" })).toBeInTheDocument();
    // Grade 4 sits in its own "locked" list after them: heading, total, and rows folded away.
    const closed = within(screen.getByRole("list", { name: "Invoiced grades (1): fees locked" })).getAllByRole("listitem");
    expect(closed).toHaveLength(1);
    const g4 = closed[0];
    expect(within(g4).getByRole("heading", { name: /Grade 4/ })).toBeInTheDocument();
    expect(g4).toHaveTextContent("KES 18,500.00");
    expect(g4).toHaveTextContent(LOCK_TEXT);
    expect(within(g4).queryByRole("textbox")).not.toBeInTheDocument();
    const details = g4.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(g4).getByText("See this grade's fees")).toBeInTheDocument();
  });

  it("starts again from new data passed without a remount", () => {
    const { rerender } = setup();
    type(box("Tuition", "Grade 4"), "1");
    rerender(<FeeGrid term={TERM_2} items={ITEMS} structures={[fee(TUITION, "grade-4", "20000.00")]} />);
    expect(box("Tuition", "Grade 4")).toHaveValue("20,000");
    expect(status()).toHaveTextContent("No unsaved changes.");
  });

  it("has no accessibility violations", async () => {
    // One compulsory and one optional item give every kind of row (item rows, both
    // sticky totals rows) plus a locked grade; more rows only repeat the same markup
    // and make axe slower.
    const { container } = render(
      <FeeGrid term={TERM_2} items={[TUITION, LUNCH]} structures={[fee(TUITION, "grade-4", "18500.00", { locked: true })]} />,
    );
    await expectNoA11yViolations(container);
  });
});
