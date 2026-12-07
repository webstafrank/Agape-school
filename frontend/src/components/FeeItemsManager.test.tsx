import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { ACTIVITY, finance, item, ITEMS, LUNCH, resetFinanceMock, TUITION } from "@/test/finance";
import { FeeItemsManager } from "./FeeItemsManager";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const row = (name: string) => screen.getByRole("group", { name: `Actions for ${name}` }).closest("li")!;

beforeEach(() => resetFinanceMock());
afterEach(() => vi.restoreAllMocks());

describe("FeeItemsManager", () => {
  it("lists items, compulsory first, with who pays and what can be done", () => {
    render(<FeeItemsManager initial={[LUNCH, TUITION, ACTIVITY]} />);
    const names = screen.getAllByRole("group", { name: /^Actions for/ }).map((g) => g.getAttribute("aria-label"));
    expect(names).toEqual(["Actions for Tuition", "Actions for Activity", "Actions for Lunch"]);
    expect(within(row("Lunch")).getByText("Opt-in")).toBeInTheDocument();
    expect(within(row("Tuition")).getByText("Every student")).toBeInTheDocument();
    // Delete is offered only for items never used.
    expect(within(row("Tuition")).queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    expect(within(row("Tuition")).getByText(/In use, so it can't be deleted/)).toBeInTheDocument();
    expect(within(row("Activity")).getByRole("button", { name: /Delete/ })).toBeInTheDocument();
  });

  it("adds an optional item", async () => {
    const user = userEvent.setup({ delay: null });
    const onChanged = vi.fn();
    finance.createFeeItem.mockResolvedValue(item({ id: 9, name: "Swimming", is_optional: true }));
    render(<FeeItemsManager initial={ITEMS} onChanged={onChanged} />);
    await user.type(screen.getByLabelText("Name"), "  Swimming ");
    await user.click(screen.getByRole("radio", { name: /Only students who opt in/ }));
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(finance.createFeeItem).toHaveBeenCalledWith({ name: "Swimming", is_optional: true });
    expect(await screen.findByText("Swimming added.")).toBeInTheDocument();
    expect(within(row("Swimming")).getByText("Opt-in")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(onChanged).toHaveBeenCalled();
  });

  it("sends one create while the first is still saving", async () => {
    let finish: (v: ReturnType<typeof item>) => void = () => {};
    finance.createFeeItem.mockImplementation(() => new Promise((r) => (finish = r)));
    render(<FeeItemsManager initial={ITEMS} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Swimming" } });
    const form = screen.getByRole("button", { name: "Add item" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form); // second submit while the first request is pending
    expect(finance.createFeeItem).toHaveBeenCalledTimes(1);
    finish(item({ id: 9, name: "Swimming" }));
    expect(await screen.findByText("Swimming added.")).toBeInTheDocument();
  });

  it("puts a server refusal next to the name field", async () => {
    const user = userEvent.setup({ delay: null });
    finance.createFeeItem.mockRejectedValue(new ApiError(400, { name: ['A fee item called "Tuition" already exists.'] }));
    render(<FeeItemsManager initial={ITEMS} />);
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("Printed on invoices, so use the name parents know. Give the item a name.");
    expect(finance.createFeeItem).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Name"), "tuition");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveAccessibleDescription('Printed on invoices, so use the name parents know. A fee item called "Tuition" already exists.'));
  });

  it("renames, deactivates and reactivates", async () => {
    const user = userEvent.setup({ delay: null });
    finance.updateFeeItem.mockImplementation(async (id, data) => ({ ...ITEMS.find((i) => i.id === id)!, ...data }));
    render(<FeeItemsManager initial={ITEMS} />);
    await user.click(within(row("Activity")).getByRole("button", { name: /Rename/ }));
    const input = screen.getByLabelText("New name for Activity");
    await user.clear(input);
    await user.type(input, "Activity fee{Enter}");
    expect(finance.updateFeeItem).toHaveBeenCalledWith(ACTIVITY.id, { name: "Activity fee" });
    expect(await screen.findByText("Renamed to Activity fee.")).toBeInTheDocument();

    await user.click(within(row("Lunch")).getByRole("button", { name: /Deactivate/ }));
    expect(finance.updateFeeItem).toHaveBeenLastCalledWith(LUNCH.id, { is_active: false });
    expect(await within(row("Lunch")).findByText("Inactive")).toBeInTheDocument();
    expect(within(row("Lunch")).getByText("Not offered for new prices.")).toBeInTheDocument();
    await user.click(within(row("Lunch")).getByRole("button", { name: /Reactivate/ }));
    expect(finance.updateFeeItem).toHaveBeenLastCalledWith(LUNCH.id, { is_active: true });
  });

  it("puts a refused rename (duplicate name) on the rename box itself", async () => {
    const user = userEvent.setup({ delay: null });
    finance.updateFeeItem.mockRejectedValue(new ApiError(400, { name: ['A fee item called "Tuition" already exists.'] }));
    render(<FeeItemsManager initial={ITEMS} />);
    await user.click(within(row("Activity")).getByRole("button", { name: /Rename/ }));
    const input = screen.getByLabelText("New name for Activity");
    await user.clear(input);
    await user.type(input, "tuition{Enter}");
    await waitFor(() => expect(input).toHaveAccessibleDescription('A fee item called "Tuition" already exists.'));
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveValue("tuition");
  });

  it("deletes an unused item after asking", async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    finance.deleteFeeItem.mockResolvedValue(null);
    render(<FeeItemsManager initial={ITEMS} />);
    await user.click(within(row("Activity")).getByRole("button", { name: /Delete/ }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Delete Activity?"));
    expect(finance.deleteFeeItem).toHaveBeenCalledWith(ACTIVITY.id);
    await waitFor(() => expect(screen.queryByRole("group", { name: "Actions for Activity" })).not.toBeInTheDocument());
  });

  it("shows a refused action on the item's own row", async () => {
    const user = userEvent.setup({ delay: null });
    finance.updateFeeItem.mockRejectedValue(new ApiError(400, { is_optional: ["This item is already on fee tables."] }));
    render(<FeeItemsManager initial={ITEMS} />);
    await user.click(within(row("Transport")).getByRole("button", { name: /Deactivate/ }));
    expect(await within(row("Transport")).findByRole("alert")).toHaveTextContent("This item is already on fee tables.");
  });

  it("guides a first-time bursar when there are no items", async () => {
    const { container } = render(<FeeItemsManager initial={[]} />);
    expect(screen.getByText(/No fee items yet. Start with the things every student pays/)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
