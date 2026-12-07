import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "@/test/axe";
import { finance, payment, resetFinanceMock } from "@/test/finance";
import { currentUrl, setUrl, setUrlLag } from "@/test/url";
import { PaymentList } from "./PaymentList";

const nav = { replace: vi.fn() };
vi.mock("next/navigation", async () => ({
  usePathname: () => "/portal/bursar/payments",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: (await import("@/test/url")).useUrlSearchParams,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  financeApi: (await import("@/test/finance")).finance,
}));
let wide = true;
vi.mock("@/lib/useMediaQuery", () => ({ useMediaQuery: () => wide }));

const LIST = [
  payment({ id: 4, receipt_number: "RCT-2027-00004", amount: "0.10" }),
  payment({ id: 5, receipt_number: "RCT-2027-00005", amount: "0.20", student: { id: 32, name: "Ben Otieno", username: "ADM-32" } }),
  payment({ id: 6, receipt_number: "RCT-2027-00006", amount: "18500.00", method: "mpesa", method_label: "M-Pesa", reference: "SGK3H7Q2LX" }),
  payment({ id: 7, receipt_number: "RCT-2027-00007", amount: "9999.00", voided: true, void_reason: "Typo" }),
];

beforeEach(() => {
  // 08:00 UTC on 10 May 2027 = 11:00 in Nairobi.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-05-10T08:00:00Z"));
  resetFinanceMock();
  setUrl("/portal/bursar/payments");
  nav.replace.mockReset();
  wide = true;
  finance.payments.mockResolvedValue(LIST);
});
afterEach(() => {
  setUrlLag(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PaymentList", () => {
  it("loads this month by default and adds up only open payments, exactly, per method", async () => {
    render(<PaymentList />);
    expect(await screen.findByTestId("payments-total")).toHaveTextContent("KES 18,500.30 received");
    expect(finance.payments).toHaveBeenCalledWith({ date_from: "2027-05-01", date_to: "2027-05-10", method: undefined, voided: undefined, student: undefined });
    expect(screen.getByText(/By method/).parentElement).toHaveTextContent("Cash: KES 0.30 (2) · M-Pesa: KES 18,500.00 (1)");
    expect(screen.getByLabelText("From")).toHaveValue("2027-05-01");
    expect(screen.getByLabelText("To")).toHaveValue("2027-05-10");
    const row = screen.getByRole("link", { name: "Receipt RCT-2027-00007 for Amy Kamau" }).closest("tr")!;
    expect(within(row).getByText("Voided")).toBeInTheDocument();
    expect(within(row).getByText("KES 9,999.00")).toHaveClass("line-through");
    expect(screen.getByRole("link", { name: "Receipt RCT-2027-00006 for Amy Kamau" })).toHaveAttribute("href", "/portal/bursar/payments/6");
  });

  it("reads filters from the URL and sends them to the server", async () => {
    setUrl("/portal/bursar/payments?from=2027-04-01&to=2027-04-30&method=mpesa&status=voided&student=31");
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    expect(finance.payments).toHaveBeenCalledWith({ date_from: "2027-04-01", date_to: "2027-04-30", method: "mpesa", voided: true, student: 31 });
    expect(screen.getByLabelText("Method")).toHaveValue("mpesa");
    expect(screen.getByLabelText("Status")).toHaveValue("voided");
  });

  it("ignores junk in the URL", async () => {
    setUrl("/portal/bursar/payments?from=2027-02-30&to=soon&method=bitcoin&status=constructor&student=1e3");
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    expect(finance.payments).toHaveBeenCalledWith({ date_from: "2027-05-01", date_to: "2027-05-10", method: undefined, voided: undefined, student: undefined });
  });

  it("writes filter changes to the URL, leaving defaults out", async () => {
    const user = userEvent.setup({ delay: null });
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    await user.selectOptions(screen.getByLabelText("Method"), "cash");
    expect(currentUrl()).toBe("/portal/bursar/payments?method=cash");
    await user.click(screen.getByRole("button", { name: "Today" }));
    expect(currentUrl()).toBe("/portal/bursar/payments?from=2027-05-10&method=cash");
  });

  it("keeps the search in the URL, so it survives reload, Back and other filter changes", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/payments?status=voided");
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    await user.type(screen.getByLabelText("Search"), "RCT-2027-00007");
    await waitFor(() => expect(currentUrl()).toBe("/portal/bursar/payments?status=voided&q=RCT-2027-00007"));
    expect(screen.getByLabelText("Search")).toHaveValue("RCT-2027-00007");
  });

  it("starts from the search in the URL and carries it into a filter change", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/payments?q=sgk3");
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    expect(screen.getByLabelText("Search")).toHaveValue("sgk3");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 payments");
    // The search is done here, not by the server.
    expect(finance.payments.mock.calls[0][0]).not.toHaveProperty("q");
    await user.selectOptions(screen.getByLabelText("Method"), "mpesa");
    expect(currentUrl()).toBe("/portal/bursar/payments?method=mpesa&q=sgk3");
  });

  it("says how much was voided, not 'KES 0.00 received', when only void payments are listed", async () => {
    setUrl("/portal/bursar/payments?status=voided");
    finance.payments.mockResolvedValue([LIST[3]]);
    render(<PaymentList />);
    expect(await screen.findByTestId("payments-total")).toHaveTextContent("KES 9,999.00 voided (not counted as received)");
  });

  it("says whose payments a ?student= link narrowed the list to, with a way back to everyone", async () => {
    const user = userEvent.setup({ delay: null });
    setUrl("/portal/bursar/payments?student=31");
    render(<PaymentList />);
    expect(await screen.findByText("Only Amy Kamau's payments")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show every student" }));
    expect(currentUrl()).toBe("/portal/bursar/payments");
  });

  it("explains a backwards date range instead of asking the server", async () => {
    setUrl("/portal/bursar/payments?from=2027-05-09&to=2027-05-01");
    render(<PaymentList />);
    expect(await screen.findByText(/From date is after the To date/)).toBeInTheDocument();
    expect(finance.payments).not.toHaveBeenCalled();
  });

  it("searches by name, admission no., receipt or reference and re-adds the total", async () => {
    const user = userEvent.setup({ delay: null });
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    await user.type(screen.getByLabelText("Search"), "sgk3");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 payments");
    expect(screen.getByTestId("payments-total")).toHaveTextContent("KES 18,500.00 received");
    await user.clear(screen.getByLabelText("Search"));
    await user.type(screen.getByLabelText("Search"), "ben");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 payments");
    await user.clear(screen.getByLabelText("Search"));
    await user.type(screen.getByLabelText("Search"), "nobody");
    expect(screen.getByText("No payments match these filters.")).toBeInTheDocument();
  });

  it("Clear filters empties the search box for good, also after a hard load with only a search", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true); // the URL reaches the components a beat late, as in a browser
    setUrl("/portal/bursar/payments?q=sgk3");
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 4 payments");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(currentUrl()).toBe("/portal/bursar/payments");
    expect(screen.getByLabelText("Search")).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent(/^4 payments/);
  });

  it("keeps every typed letter while its own writes reach the URL a beat late", async () => {
    const user = userEvent.setup({ delay: null });
    setUrlLag(true);
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    await user.type(screen.getByLabelText("Search"), "RCT-2027-00007");
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(screen.getByLabelText("Search")).toHaveValue("RCT-2027-00007");
    expect(currentUrl()).toBe("/portal/bursar/payments?q=RCT-2027-00007");
  });

  it("uses cards on phones", async () => {
    wide = false;
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Receipt RCT/ })).toHaveLength(4);
    // A card's label replaces what it shows, so it carries the date, amount and status too.
    expect(screen.getByRole("link", { name: "Receipt RCT-2027-00007 for Amy Kamau, 10 May 2027, KES 9,999.00, Voided" })).toBeInTheDocument();
  });

  it("says when the dates hold no payments", async () => {
    finance.payments.mockResolvedValue([]);
    render(<PaymentList />);
    expect(await screen.findByText("No payments in these dates.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Record a payment/ })).toHaveAttribute("href", "/portal/bursar/payments/new");
  });

  it("has no accessibility violations", async () => {
    render(<PaymentList />);
    await screen.findByTestId("payments-total");
    await expectNoA11yViolations(document.body);
  });
});
