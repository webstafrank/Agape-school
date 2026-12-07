import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { CATEGORIES, category, finance, FOOD, MAINTENANCE, resetFinanceMock, SALARIES, UNIFORMS } from "@/test/finance";
import { ExpenseCategoriesManager } from "./ExpenseCategoriesManager";
import { ExpenseCategoriesSetup } from "./ExpenseCategoriesSetup";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/expenses/categories" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const row = (name: string) => screen.getByRole("group", { name: `Actions for ${name}` }).closest("li")!;
const setup = () => userEvent.setup({ delay: null });

beforeEach(() => resetFinanceMock());
afterEach(() => vi.restoreAllMocks());

describe("ExpenseCategoriesSetup (the page)", () => {
  it("loads every category, inactive ones included, and links back to the expense screens", async () => {
    render(<ExpenseCategoriesSetup />);
    expect(await screen.findByRole("group", { name: "Actions for Uniforms" })).toBeInTheDocument();
    expect(finance.expenseCategories).toHaveBeenCalledWith(true);
    expect(screen.getByRole("link", { name: "All expenses" })).toHaveAttribute("href", "/portal/bursar/expenses");
    expect(screen.getByRole("link", { name: "Record an expense" })).toHaveAttribute("href", "/portal/bursar/expenses/new");
  });
});

describe("ExpenseCategoriesManager", () => {
  it("lists active categories first by name, then inactive ones, each with its usage count", () => {
    render(<ExpenseCategoriesManager initial={[UNIFORMS, SALARIES, MAINTENANCE, FOOD]} />);
    const names = screen.getAllByRole("group", { name: /^Actions for/ }).map((g) => g.getAttribute("aria-label"));
    expect(names).toEqual(["Actions for Food", "Actions for Maintenance", "Actions for Salaries", "Actions for Uniforms"]);
    expect(within(row("Salaries")).getByText("Used on 12 expenses")).toBeInTheDocument();
    expect(within(row("Food")).getByText("Used on 3 expenses")).toBeInTheDocument();
    expect(within(row("Uniforms")).getByText("Used on 1 expense")).toBeInTheDocument();
    expect(within(row("Maintenance")).getByText("Not used yet")).toBeInTheDocument();
    expect(within(row("Uniforms")).getByText("Inactive")).toBeInTheDocument();
    expect(within(row("Uniforms")).getByRole("button", { name: "Reactivate Uniforms" })).toBeInTheDocument();
  });

  it("offers Delete only while a category is unused, and says to deactivate a used one instead", () => {
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    expect(within(row("Maintenance")).getByRole("button", { name: "Delete Maintenance" })).toBeInTheDocument();
    for (const name of ["Food", "Salaries", "Uniforms"]) {
      expect(within(row(name)).queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    }
    expect(within(row("Food")).getByText(/can't be deleted.*Deactivate it instead/)).toBeInTheDocument();
  });

  it("adds a category with the name trimmed and puts it in order", async () => {
    const user = setup();
    finance.createExpenseCategory.mockResolvedValue(category({ id: 20, name: "Electricity" }));
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.type(screen.getByLabelText("Name"), "  Electricity ");
    await user.click(screen.getByRole("button", { name: "Add category" }));
    expect(finance.createExpenseCategory).toHaveBeenCalledWith({ name: "Electricity" });
    expect(await screen.findByText(/Electricity added/)).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    const names = screen.getAllByRole("group", { name: /^Actions for/ }).map((g) => g.getAttribute("aria-label"));
    expect(names.slice(0, 2)).toEqual(["Actions for Electricity", "Actions for Food"]);
    expect(within(row("Electricity")).getByRole("button", { name: "Delete Electricity" })).toBeInTheDocument();
  });

  it("refuses a blank name before sending", async () => {
    const user = setup();
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.type(screen.getByLabelText("Name"), "   ");
    await user.click(screen.getByRole("button", { name: "Add category" }));
    expect(finance.createExpenseCategory).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(/Give the category a name/);
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it.each([
    ['A category called "Food" already exists.'],
    ["Ensure this field has no more than 80 characters."],
  ])("shows the server's refusal (%s) under the name field, linked to it", async (message) => {
    const user = setup();
    finance.createExpenseCategory.mockRejectedValue(new ApiError(400, { name: [message] }));
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.type(screen.getByLabelText("Name"), "food");
    await user.click(screen.getByRole("button", { name: "Add category" }));
    const input = screen.getByLabelText("Name");
    await waitFor(() => expect(input).toHaveAccessibleDescription(expect.stringContaining(message)));
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveValue("food"); // kept, so it can be corrected
  });

  it("sends one create while the first is still saving", async () => {
    let finish: (v: ReturnType<typeof category>) => void = () => {};
    finance.createExpenseCategory.mockImplementation(() => new Promise((r) => (finish = r)));
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Fuel" } });
    const form = screen.getByRole("button", { name: "Add category" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(finance.createExpenseCategory).toHaveBeenCalledTimes(1);
    finish(category({ id: 21, name: "Fuel" }));
    expect(await screen.findByText(/Fuel added/)).toBeInTheDocument();
  });

  it("renames a category", async () => {
    const user = setup();
    finance.updateExpenseCategory.mockResolvedValue({ ...FOOD, name: "Food and kitchen" });
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Food")).getByRole("button", { name: "Rename Food" }));
    const box = screen.getByLabelText("New name for Food");
    expect(box).toHaveFocus();
    await user.clear(box);
    await user.type(box, "Food and kitchen");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(finance.updateExpenseCategory).toHaveBeenCalledWith(FOOD.id, { name: "Food and kitchen" });
    expect(await screen.findByText(/Renamed to Food and kitchen/)).toBeInTheDocument();
    expect(within(row("Food and kitchen")).getByText("Used on 3 expenses")).toBeInTheDocument();
  });

  it("shows a refused rename under the rename box and keeps it open", async () => {
    const user = setup();
    finance.updateExpenseCategory.mockRejectedValue(new ApiError(400, { name: ['A category called "Salaries" already exists.'] }));
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Food")).getByRole("button", { name: "Rename Food" }));
    const box = screen.getByLabelText("New name for Food");
    await user.clear(box);
    await user.type(box, "salaries");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(box).toHaveAccessibleDescription('A category called "Salaries" already exists.'));
    expect(box).toHaveAttribute("aria-invalid", "true");
  });

  it("deactivates a used category and reactivates it", async () => {
    const user = setup();
    finance.updateExpenseCategory
      .mockResolvedValueOnce({ ...FOOD, is_active: false })
      .mockResolvedValueOnce({ ...FOOD, is_active: true });
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Food")).getByRole("button", { name: "Deactivate Food" }));
    expect(finance.updateExpenseCategory).toHaveBeenLastCalledWith(FOOD.id, { is_active: false });
    expect(await screen.findByText(/Food is inactive/)).toBeInTheDocument();
    expect(within(row("Food")).getByText("Inactive")).toBeInTheDocument();
    // Inactive ones sort after the active ones.
    const names = screen.getAllByRole("group", { name: /^Actions for/ }).map((g) => g.getAttribute("aria-label"));
    expect(names).toEqual(["Actions for Maintenance", "Actions for Salaries", "Actions for Food", "Actions for Uniforms"]);
    await user.click(within(row("Food")).getByRole("button", { name: "Reactivate Food" }));
    expect(finance.updateExpenseCategory).toHaveBeenLastCalledWith(FOOD.id, { is_active: true });
    expect(await screen.findByText("Food is active again.")).toBeInTheDocument();
  });

  it("deletes an unused category after confirming", async () => {
    const user = setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    finance.deleteExpenseCategory.mockResolvedValue(null);
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Maintenance")).getByRole("button", { name: "Delete Maintenance" }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Delete Maintenance?"));
    expect(finance.deleteExpenseCategory).toHaveBeenCalledWith(MAINTENANCE.id);
    expect(await screen.findByText("Maintenance deleted.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Actions for Maintenance" })).not.toBeInTheDocument();
  });

  it("does nothing when the delete is not confirmed", async () => {
    const user = setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Maintenance")).getByRole("button", { name: "Delete Maintenance" }));
    expect(finance.deleteExpenseCategory).not.toHaveBeenCalled();
  });

  it("shows the server's refusal when the category got its first expense meanwhile, and keeps it", async () => {
    const user = setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const message = "Maintenance is used by an expense, so it can't be deleted. Deactivate it instead.";
    finance.deleteExpenseCategory.mockRejectedValue(new ApiError(400, { detail: message }));
    render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await user.click(within(row("Maintenance")).getByRole("button", { name: "Delete Maintenance" }));
    expect(await within(row("Maintenance")).findByRole("alert")).toHaveTextContent(message);
  });

  it("says what to do when there are no categories yet", () => {
    render(<ExpenseCategoriesManager initial={[]} />);
    expect(screen.getByText(/No categories yet\. Add the headings you spend under/)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ExpenseCategoriesManager initial={CATEGORIES} />);
    await expectNoA11yViolations(container);
  });
});
