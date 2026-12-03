import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { fee, finance, LUNCH, resetFinanceMock, TERM_1, TERM_2, TUITION } from "@/test/finance";
import { FeeSetup } from "./FeeSetup";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/fees", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

beforeEach(() => {
  resetFinanceMock();
  finance.feeStructures.mockImplementation(async ({ term }) => (term === TERM_2.id ? [] : [fee(TUITION, "grade-4", "18000.00", { term: 1 })]));
});
afterEach(() => vi.restoreAllMocks());

describe("FeeSetup", () => {
  it("opens on the current term and offers to copy the previous one", async () => {
    render(<FeeSetup />);
    expect(await screen.findByRole("table", { name: "Fees for Term 2 2027" })).toBeInTheDocument();
    expect(screen.getByLabelText("Term")).toHaveValue("2");
    expect(screen.getByRole("button", { name: /Copy fees from Term 1 2027/ })).toBeEnabled();
    // The setup steps mark this page.
    const steps = screen.getByRole("navigation", { name: "Setting up a term's fees" });
    expect(within(steps).getByRole("link", { name: /Term fees/ })).toHaveAttribute("aria-current", "step");
  });

  it("explains copying first, then reports grade by grade in plain words", async () => {
    const user = userEvent.setup({ delay: null });
    render(<FeeSetup />);
    await user.click(await screen.findByRole("button", { name: /Copy fees from Term 1 2027/ }));
    expect(screen.getByRole("heading", { name: "Copy Term 1 2027 fees into Term 2 2027?" })).toBeInTheDocument();
    expect(screen.getByText(/Locked \(invoiced\) grades are never changed/)).toBeInTheDocument();
    expect(finance.copyFees).not.toHaveBeenCalled();

    finance.copyFees.mockResolvedValue({
      copied: { "grade-4": 2 },
      skipped: { "grade-5": "locked", "grade-6": "already_has_fees" },
      skipped_inactive_items: { "grade-4": ["Swimming"] },
      rows_copied: 2,
    });
    finance.feeStructures.mockResolvedValue([fee(TUITION, "grade-4", "18000.00"), fee(LUNCH, "grade-4", "4000.00")]);
    await user.click(screen.getByRole("button", { name: "Copy fees" }));
    expect(finance.copyFees).toHaveBeenCalledWith(TERM_1.id, TERM_2.id);
    const report = (await screen.findByRole("heading", { name: "What was copied" })).closest<HTMLElement>("[role=status]")!;
    expect(report).toHaveTextContent("2 fees copied.");
    expect(report).toHaveTextContent("Grade 4: 2 fees copied.");
    expect(report).toHaveTextContent("Grade 5: skipped, its fees are locked because it has been invoiced.");
    expect(report).toHaveTextContent("Grade 6: skipped, it already has fees for this term.");
    expect(report).toHaveTextContent("Grade 4: Swimming not copied (inactive).");
    // The table reloads with the copied fees.
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Tuition for Grade 4" })).toHaveValue("18,000"));
  });

  it("shows the server's reason when copying is refused", async () => {
    const user = userEvent.setup({ delay: null });
    finance.copyFees.mockRejectedValue(new ApiError(400, { from_term: ["Term 1 2027 has no fees set, so there is nothing to copy."] }));
    render(<FeeSetup />);
    await user.click(await screen.findByRole("button", { name: /Copy fees from Term 1 2027/ }));
    await user.click(screen.getByRole("button", { name: "Copy fees" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("has no fees set, so there is nothing to copy");
  });

  it("can't copy into the first term, and says why", async () => {
    const user = userEvent.setup({ delay: null });
    render(<FeeSetup />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Term"), "1");
    const button = await screen.findByRole("button", { name: /Copy fees from an earlier term/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("There is no earlier term to copy from.");
  });

  it("won't copy over unsaved typing, and asks before switching term", async () => {
    const user = userEvent.setup({ delay: null });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<FeeSetup />);
    await user.type(await screen.findByRole("textbox", { name: "Tuition for Grade 1" }), "15000");
    const copy = screen.getByRole("button", { name: /Copy fees from Term 1 2027/ });
    expect(copy).toBeDisabled();
    expect(copy).toHaveAccessibleDescription("Save or undo your changes before copying.");
    await user.selectOptions(screen.getByLabelText("Term"), "1");
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByLabelText("Term")).toHaveValue("2");
    expect(screen.getByRole("textbox", { name: "Tuition for Grade 1" })).toHaveValue("15000");
  });
});
