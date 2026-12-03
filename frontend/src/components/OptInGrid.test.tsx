import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type StudentFeeOption } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, ITEMS, LUNCH, resetFinanceMock, setupStatus, student, TRANSPORT } from "@/test/finance";
import { OptInGrid } from "./OptInGrid";
import { OptIns } from "./OptIns";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar/opt-ins" }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const G4 = { id: 5, name: "Grade 4 Blue", grade: "grade-4" as const };
const PP1 = { id: 6, name: "PP1 Sunflower", grade: "pp1" as const };
const AMY = student(31, "Amy Kamau", G4);
const BEN = student(32, "Ben Otieno", G4);
const option = (id: number, s: number, item: number): StudentFeeOption => ({
  id, student: s, student_name: "", fee_item: item, fee_item_name: "", created_at: "2027-01-01T00:00:00Z", created_by_name: null,
});

beforeEach(() => resetFinanceMock());

function renderGrid(options: StudentFeeOption[] = [option(500, AMY.id, LUNCH.id)]) {
  const user = userEvent.setup({ delay: null });
  const onChanged = vi.fn();
  const view = render(<OptInGrid classLabel="Grade 4 Blue" students={[AMY, BEN]} items={[LUNCH, TRANSPORT]} options={options} onChanged={onChanged} />);
  return { user, onChanged, ...view };
}

describe("OptInGrid", () => {
  it("shows a named tick box per student and item, with counts per item", () => {
    renderGrid();
    expect(screen.getByRole("checkbox", { name: "Lunch for Amy Kamau" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Lunch for Ben Otieno" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Transport for Amy Kamau" })).not.toBeChecked();
    expect(screen.getByRole("columnheader", { name: /Lunch/ })).toHaveTextContent("1 of 2 ticked");
    expect(screen.getByRole("columnheader", { name: /Transport/ })).toHaveTextContent("0 of 2 ticked");
  });

  it("saves a tick straight away", async () => {
    const { user, onChanged } = renderGrid();
    finance.addFeeOption.mockResolvedValue(option(501, BEN.id, LUNCH.id));
    await user.click(screen.getByRole("checkbox", { name: "Lunch for Ben Otieno" }));
    expect(finance.addFeeOption).toHaveBeenCalledWith(BEN.id, LUNCH.id);
    expect(screen.getByRole("checkbox", { name: "Lunch for Ben Otieno" })).toBeChecked();
    await waitFor(() => expect(screen.getByRole("columnheader", { name: /Lunch/ })).toHaveTextContent("2 of 2 ticked"));
    expect(onChanged).toHaveBeenCalled();

    // Unticking removes that exact opt-in.
    finance.removeFeeOption.mockResolvedValue(null);
    await user.click(screen.getByRole("checkbox", { name: "Lunch for Ben Otieno" }));
    expect(finance.removeFeeOption).toHaveBeenCalledWith(501);
    expect(screen.getByRole("checkbox", { name: "Lunch for Ben Otieno" })).not.toBeChecked();
  });

  it("shows the tick at once, then rolls it back with the reason when the server refuses", async () => {
    const { user } = renderGrid();
    let reject!: (e: unknown) => void;
    finance.addFeeOption.mockReturnValue(new Promise((_, r) => (reject = r)));
    const box = screen.getByRole("checkbox", { name: "Transport for Ben Otieno" });
    await user.click(box);
    expect(box).toBeChecked(); // optimistic
    expect(screen.getByRole("columnheader", { name: /Transport/ })).toHaveTextContent("1 of 2 ticked");
    // A second tap while it is saving sends nothing.
    await user.click(box);
    expect(finance.addFeeOption).toHaveBeenCalledTimes(1);

    await act(async () => reject(new ApiError(400, { fee_item: ['"Transport" is inactive. Reactivate it first.'] })));
    expect(box).not.toBeChecked();
    expect(screen.getByRole("columnheader", { name: /Transport/ })).toHaveTextContent("0 of 2 ticked");
    const rowHeader = screen.getByRole("rowheader", { name: /Ben Otieno/ });
    expect(within(rowHeader).getByRole("alert")).toHaveTextContent(
      'Couldn\'t save Transport for Ben Otieno. The box was put back. "Transport" is inactive. Reactivate it first.',
    );
    expect(box).toHaveAccessibleDescription(/The box was put back/);
  });

  it("rolls back an untick that fails", async () => {
    const { user } = renderGrid();
    finance.removeFeeOption.mockRejectedValue(new TypeError("Failed to fetch"));
    const box = screen.getByRole("checkbox", { name: "Lunch for Amy Kamau" });
    await user.click(box);
    await waitFor(() => expect(box).toBeChecked());
    expect(screen.getByRole("rowheader", { name: /Amy Kamau/ })).toHaveTextContent(/Couldn't save Lunch for Amy Kamau/);
  });

  it("on a phone, shows one card per student with named tick boxes and count chips", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    const { user, container } = renderGrid();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: /Grade 4 Blue/ })).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole("checkbox", { name: "Lunch for Amy Kamau" })).toBeChecked();
    expect(within(cards[1]).getByRole("checkbox", { name: "Transport for Ben Otieno" })).not.toBeChecked();
    const chips = screen.getByRole("list", { name: "Ticked in this class" });
    expect(chips).toHaveTextContent("Lunch: 1 of 2 ticked");
    finance.addFeeOption.mockResolvedValue(option(502, BEN.id, TRANSPORT.id));
    await user.click(within(cards[1]).getByRole("checkbox", { name: "Transport for Ben Otieno" }));
    expect(chips).toHaveTextContent("Transport: 1 of 2 ticked");
    await expectNoA11yViolations(container);
    vi.unstubAllGlobals();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderGrid();
    await expectNoA11yViolations(container);
  });
});

describe("OptIns page", () => {
  it("lists classes from the student list and loads the chosen class's ticks", async () => {
    const user = userEvent.setup({ delay: null });
    finance.students.mockResolvedValue([AMY, BEN, student(40, "Cara Wanjiru", PP1), student(41, "Dan Mwangi", null)]);
    finance.feeOptions.mockImplementation(async (p: { school_class?: number } = {}) =>
      p.school_class === G4.id ? [option(500, AMY.id, LUNCH.id)] : [],
    );
    render(<OptIns />);
    const picker = await screen.findByLabelText("Class");
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual(["PP1 Sunflower (1 student)", "Grade 4 Blue (2 students)"]);
    expect(screen.getByText("1 student not in a class is not shown.")).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: "Lunch for Cara Wanjiru" })).not.toBeChecked();
    await user.selectOptions(picker, String(G4.id));
    expect(await screen.findByRole("checkbox", { name: "Lunch for Amy Kamau" })).toBeChecked();
    expect(finance.feeOptions).toHaveBeenCalledWith({ school_class: G4.id });
    // Only active optional items get a column.
    expect(screen.queryByRole("checkbox", { name: /Tuition/ })).not.toBeInTheDocument();
    expect(finance.feeItems).toHaveBeenCalledWith(true);
  });

  it("counts a tick in the setup steps without fetching the setup status again", async () => {
    const user = userEvent.setup({ delay: null });
    finance.students.mockResolvedValue([AMY, BEN]);
    finance.setupStatus.mockResolvedValue(setupStatus({ opt_ins: 1 }));
    finance.addFeeOption.mockResolvedValue(option(501, BEN.id, LUNCH.id));
    render(<OptIns />);
    const step = await screen.findByRole("link", { name: /Optional items/ });
    await waitFor(() => expect(step).toHaveTextContent("1 tick so far"));
    await user.click(await screen.findByRole("checkbox", { name: "Lunch for Ben Otieno" }));
    await waitFor(() => expect(step).toHaveTextContent("2 ticks so far"));
    expect(finance.setupStatus).toHaveBeenCalledTimes(1);
  });

  it("tells the bursar to add an optional item first when there is none", async () => {
    finance.students.mockResolvedValue([AMY]);
    finance.feeItems.mockResolvedValue(ITEMS.filter((i) => !i.is_optional));
    render(<OptIns />);
    expect(await screen.findByText(/There are no active optional items yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Fee items" })).toHaveAttribute("href", "/portal/bursar/fee-items");
  });
});
