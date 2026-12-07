import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, invoice, resetFinanceMock, TERM_1, TERM_2 } from "@/test/finance";
import { currentUrl, setUrl } from "@/test/url";
import { InvoiceList } from "./InvoiceList";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", async () => ({
  usePathname: () => "/portal/bursar/invoices",
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: (await import("@/test/url")).useUrlSearchParams,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));

const INVOICES = [
  invoice({ id: 7, number: "INV-2027-00007", total: "23000.00" }),
  invoice({ id: 8, number: "INV-2027-00008", student: { id: 32, name: "Ben Otieno", username: "ADM-32" }, total: "18500.50" }),
  invoice({
    id: 9, number: "INV-2027-00009", student: { id: 40, name: "Cara Wanjiru", username: "ADM-40" },
    school_class: { id: 6, name: "PP1 Sunflower" }, total: "12000.00",
  }),
  invoice({ id: 10, number: "INV-2027-00010", student: { id: 41, name: "Dan Mwangi", username: "ADM-41" }, total: "9000.00", voided: true }),
];

beforeEach(() => {
  resetFinanceMock();
  setUrl("/portal/bursar/invoices");
  nav.replace.mockReset();
  finance.invoices.mockResolvedValue(INVOICES);
});

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("InvoiceList", () => {
  it("lists open invoices for the current term with number, student, class, total and status", async () => {
    render(<InvoiceList />);
    expect(await screen.findByRole("link", { name: "Invoice INV-2027-00007 for Amy Kamau" })).toHaveAttribute("href", "/portal/bursar/invoices/7");
    expect(finance.invoices).toHaveBeenCalledWith({ term: TERM_2.id });
    // Default is every invoice, which is also the "cleared" state: no Clear button on first load.
    expect(rows()).toHaveLength(4);
    expect(screen.getByLabelText("Status")).toHaveValue("all");
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    expect(rows()[1]).toHaveTextContent("INV-2027-00008Ben OtienoADM-32Grade 4 BlueKES 18,500.50Open");
    expect(rows()[3]).toHaveTextContent("Voided");
    expect(screen.getByRole("status")).toHaveTextContent("4 invoices");
    expect(screen.getByRole("status")).toHaveTextContent("KES 53,500.50 billed on open invoices shown");
  });

  it("writes class and status filters to the URL", async () => {
    const user = userEvent.setup({ delay: null });
    render(<InvoiceList />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Status"), "voided");
    expect(currentUrl()).toBe("/portal/bursar/invoices?term=2&status=voided");
    await user.selectOptions(screen.getByLabelText("Class"), "6");
    expect(currentUrl()).toBe("/portal/bursar/invoices?term=2&class=6&status=voided");
  });

  it("reads class and status filters from the URL, and clears them", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/invoices?term=2&status=voided");
    const { unmount } = render(<InvoiceList />);
    await screen.findByRole("table");
    expect(screen.getByLabelText("Status")).toHaveValue("voided");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("INV-2027-00010")]);
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(currentUrl()).toBe("/portal/bursar/invoices?term=2");
    unmount();

    setUrl("/portal/bursar/invoices?term=2&class=6");
    render(<InvoiceList />);
    await screen.findByRole("table");
    expect(screen.getByLabelText("Class")).toHaveValue("6");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("Cara Wanjiru")]);
  });

  it.each([
    ["status=constructor", "inherited object key"],
    ["status=toString", "inherited object key"],
    ["class=999", "class with no invoices this term"],
    ["class=1e3", "number in exponent form"],
    ["class=-6", "negative id"],
    ["class=6.0", "decimal id"],
  ])("treats junk filter ?%s (%s) as no filter, so dropdown and list agree", async (junk) => {
    setUrl(`/portal/bursar/invoices?term=2&${junk}`);
    render(<InvoiceList />);
    await screen.findByRole("table");
    expect(screen.getByLabelText("Class")).toHaveValue("");
    expect(screen.getByLabelText("Status")).toHaveValue("all");
    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("searches by name or admission number on the page", async () => {
    render(<InvoiceList />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "adm-32" } });
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("Ben Otieno")]);
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "zzz" } });
    expect(screen.getByText("No invoices match these filters.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(rows()).toHaveLength(4);
  });

  it("follows ?term= and changes term through the URL", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/invoices?term=1");
    render(<InvoiceList />);
    await screen.findByRole("table");
    expect(finance.invoices).toHaveBeenCalledWith({ term: TERM_1.id });
    expect(screen.getByLabelText("Term")).toHaveValue("1");
    await user.selectOptions(screen.getByLabelText("Term"), "2");
    expect(currentUrl()).toBe("/portal/bursar/invoices?term=2");
  });

  it("points a first-time bursar to Generate when a term has no invoices", async () => {
    finance.invoices.mockResolvedValue([]);
    render(<InvoiceList />);
    expect(await screen.findByText(/No invoices for Term 2 2027 yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Generate invoices" })).toHaveAttribute("href", "/portal/bursar/invoices/generate");
  });

  it("shows cards on a phone, each linking to the invoice", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    render(<InvoiceList />);
    const link = await screen.findByRole("link", { name: "Invoice INV-2027-00009 for Cara Wanjiru" });
    expect(link).toHaveTextContent("KES 12,000.00");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<InvoiceList />);
    await screen.findByRole("table");
    await expectNoA11yViolations(container);
  });
});
