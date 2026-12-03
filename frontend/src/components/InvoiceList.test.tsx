import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, invoice, resetFinanceMock, TERM_1, TERM_2 } from "@/test/finance";
import { InvoiceList } from "./InvoiceList";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/portal/bursar/invoices",
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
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
  nav.search = "";
  nav.replace.mockReset();
  finance.invoices.mockResolvedValue(INVOICES);
});

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("InvoiceList", () => {
  it("lists open invoices for the current term with number, student, class, total and status", async () => {
    render(<InvoiceList />);
    expect(await screen.findByRole("link", { name: "Invoice INV-2027-00007 for Amy Kamau" })).toHaveAttribute("href", "/portal/bursar/invoices/7");
    expect(finance.invoices).toHaveBeenCalledWith({ term: TERM_2.id });
    expect(rows()).toHaveLength(3); // open only by default
    expect(rows()[1]).toHaveTextContent("INV-2027-00008Ben OtienoADM-32Grade 4 BlueKES 18,500.50Open");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 3 of 4 invoices");
    expect(screen.getByRole("status")).toHaveTextContent("KES 53,500.50 billed on open invoices shown");
  });

  it("filters by class, status and search", async () => {
    const user = userEvent.setup();
    render(<InvoiceList />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Status"), "voided");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("INV-2027-00010")]);
    expect(rows()[0]).toHaveTextContent("Voided");
    await user.selectOptions(screen.getByLabelText("Status"), "all");
    await user.selectOptions(screen.getByLabelText("Class"), "6");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("Cara Wanjiru")]);
    await user.selectOptions(screen.getByLabelText("Class"), "");
    await user.type(screen.getByLabelText("Search"), "adm-32");
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining("Ben Otieno")]);
    await user.clear(screen.getByLabelText("Search"));
    await user.type(screen.getByLabelText("Search"), "zzz");
    expect(screen.getByText("No invoices match these filters.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(rows()).toHaveLength(4);
  });

  it("follows ?term= and changes term through the URL", async () => {
    const user = userEvent.setup();
    nav.search = "term=1";
    render(<InvoiceList />);
    await screen.findByRole("table");
    expect(finance.invoices).toHaveBeenCalledWith({ term: TERM_1.id });
    expect(screen.getByLabelText("Term")).toHaveValue("1");
    await user.selectOptions(screen.getByLabelText("Term"), "2");
    expect(nav.replace).toHaveBeenCalledWith("/portal/bursar/invoices?term=2");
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
