import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SchoolProfile, User } from "@/lib/api";
import { activeLink, PortalLayout } from "./PortalLayout";
import { useSchoolProfile } from "./PortalProfile";

const nav = vi.hoisted(() => ({ pathname: "/portal/student/results" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const api = vi.hoisted(() => ({ getSchoolProfile: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));

const student: User = { id: 1, username: "TEST-A", first_name: "Testa", last_name: "Example", email: "", role: "student" };
const teacher: User = { id: 7, username: "STAFF-T", first_name: "Tutor", last_name: "Example", email: "", role: "staff" };
const STUDENT_PROFILE: SchoolProfile = {
  id: 1, username: "TEST-A", name: "Testa Example", role: "student",
  school_class: { id: 3, name: "Grade 5 Demo", grade: "grade-5", grade_label: "Grade 5", section: "primary", year: 2026 },
};

beforeEach(() => {
  nav.pathname = "/portal/student/results";
  api.getSchoolProfile.mockReset();
  api.getSchoolProfile.mockResolvedValue(STUDENT_PROFILE);
});

function renderLayout(user: User = student, onLogout = vi.fn()) {
  const utils = render(
    <PortalLayout user={user} onLogout={onLogout}>
      <h1>Page body</h1>
    </PortalLayout>,
  );
  return { ...utils, onLogout };
}

const linkNames = (navEl: HTMLElement) => within(navEl).getAllByRole("link").map((l) => l.textContent);

describe("PortalLayout sidebar", () => {
  it("shows the student's profile card and only student links, grouped", async () => {
    renderLayout();
    const menu = screen.getByRole("navigation", { name: "Student portal menu" });
    expect(linkNames(menu)).toEqual(["Home", "My results", "Timetable", "Announcements", "Fees", "My receipts", "My profile"]);
    expect(within(menu).getByRole("list", { name: "My learning" })).toHaveTextContent("My resultsTimetable");
    expect(within(menu).queryByRole("link", { name: /Enter results/ })).not.toBeInTheDocument();

    expect(screen.getByText("Testa Example")).toBeInTheDocument();
    expect(screen.getByText("TEST-A")).toBeInTheDocument();
    expect(screen.getByText("Student")).toBeInTheDocument(); // role line until the profile arrives
    expect(await screen.findByText("Grade 5 Demo")).toBeInTheDocument();
    expect(screen.getAllByText("TE")).not.toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Page body" })).toBeInTheDocument();
  });

  it("shows only staff links to a teacher, and their class-teacher role", async () => {
    nav.pathname = "/portal/staff";
    api.getSchoolProfile.mockResolvedValue({ id: 7, username: "STAFF-T", name: "Tutor Example", role: "staff",
      assignments: [], class_teacher_of: [{ id: 3, name: "Grade 5 Demo" }] });
    renderLayout(teacher);
    const menu = screen.getByRole("navigation", { name: "Staff portal menu" });
    expect(linkNames(menu)).toEqual(["Home", "Enter results", "Announcements", "My profile"]);
    expect(within(menu).getByRole("link", { name: "Enter results" })).toHaveAttribute("href", "/portal/staff/results");
    expect(within(menu).queryByRole("link", { name: /Fees|My results|Timetable/ })).not.toBeInTheDocument();
    expect(await screen.findByText("Class teacher, Grade 5 Demo")).toBeInTheDocument();
  });

  it("shows only bursar links to the bursar, labelled as the bursar (never as a student)", async () => {
    nav.pathname = "/portal/bursar";
    api.getSchoolProfile.mockResolvedValue({ id: 5, username: "BURSAR-1", name: "Bursara Example", role: "bursar",
      details: { staff_number: "EMP-0007", phone: "" } });
    renderLayout({ id: 5, username: "BURSAR-1", first_name: "Bursara", last_name: "Example", email: "", role: "bursar" });
    const menu = screen.getByRole("navigation", { name: "Bursar portal menu" });
    expect(linkNames(menu)).toEqual([
      "Home", "Fee items", "Term fees", "Optional items", "Generate invoices", "Invoices", "Record payment", "Payments",
      "Record expense", "Expenses", "Categories",
      "Payments & expenses", "Balances & arrears",
      "Announcements", "My profile",
    ]);
    const moneyIn = within(menu).getByRole("list", { name: "Money in" });
    expect(within(moneyIn).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/portal/bursar/payments/new", "/portal/bursar/payments",
    ]);
    // Money out, straight after Money in: record, the list, and the categories page.
    const moneyOut = within(menu).getByRole("list", { name: "Money out" });
    expect(within(moneyOut).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/portal/bursar/expenses/new", "/portal/bursar/expenses", "/portal/bursar/expenses/categories",
    ]);
    const reports = within(menu).getByRole("list", { name: "Reports" });
    expect(within(reports).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/portal/bursar/reports", "/portal/bursar/reports/balances",
    ]);
    expect(within(menu).getByRole("link", { name: "Announcements" })).toHaveAttribute("href", "/portal/bursar/announcements");
    // The Finance group, in the order a term is set up.
    const finance = within(menu).getByRole("list", { name: "Finance" });
    expect(within(finance).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/portal/bursar/fee-items", "/portal/bursar/fees", "/portal/bursar/opt-ins",
      "/portal/bursar/invoices/generate", "/portal/bursar/invoices",
    ]);
    expect(within(menu).queryByRole("link", { name: /Fees|My results|Timetable|Enter results/ })).not.toBeInTheDocument();
    expect(screen.getByText("Staff ID")).toBeInTheDocument();
    expect(screen.getByText("Bursar")).toBeInTheDocument();
    await act(async () => {});
    // Still the bursar once the profile has loaded: no class line, no "Not placed in a class yet".
    expect(screen.getByText("Bursar")).toBeInTheDocument();
    expect(screen.queryByText(/Not placed|Admission no\./)).not.toBeInTheDocument();
  });

  it("says a student isn't placed yet, and falls back to the role if the profile fails", async () => {
    api.getSchoolProfile.mockResolvedValueOnce({ ...STUDENT_PROFILE, school_class: null });
    const { unmount } = renderLayout();
    expect(await screen.findByText("Not placed in a class yet")).toBeInTheDocument();
    unmount();

    api.getSchoolProfile.mockRejectedValueOnce(new TypeError("fetch failed"));
    renderLayout();
    await act(async () => {});
    expect(screen.getByText("Student")).toBeInTheDocument();
  });

  it("marks only the current page's link with aria-current", () => {
    renderLayout();
    const menu = screen.getByRole("navigation", { name: "Student portal menu" });
    expect(within(menu).getByRole("link", { name: "My results" })).toHaveAttribute("aria-current", "page");
    const current = within(menu).getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(within(menu).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("puts Log out in the sidebar", async () => {
    const { onLogout } = renderLayout();
    await userEvent.setup().click(screen.getByRole("button", { name: "Log out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("shares one profile request with the page inside it", async () => {
    function Page() {
      const p = useSchoolProfile();
      return <p>{p.status === "ready" ? `page sees ${p.data.username}` : "page waiting"}</p>;
    }
    render(
      <PortalLayout user={student} onLogout={vi.fn()}>
        <Page />
      </PortalLayout>,
    );
    expect(await screen.findByText("page sees TEST-A")).toBeInTheDocument();
    expect(api.getSchoolProfile).toHaveBeenCalledTimes(1);
  });
});

describe("PortalLayout mobile menu", () => {
  const panelOf = (button: HTMLElement) => document.getElementById(button.getAttribute("aria-controls")!)!;

  it("opens and closes the menu from the button", async () => {
    renderLayout();
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Portal menu" });
    const panel = panelOf(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(panel.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(within(panel).getByRole("navigation", { name: "Student portal menu" })).toBeInTheDocument();

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(panel.className).toMatch(/(^|\s)block(\s|$)/);

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on Escape and returns focus to the Menu button", async () => {
    renderLayout();
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Portal menu" });
    await user.click(button);
    within(panelOf(button)).getByRole("link", { name: "Fees" }).focus();
    await user.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("closes when a link is clicked", async () => {
    renderLayout();
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Portal menu" });
    await user.click(button);
    await user.click(within(panelOf(button)).getByRole("link", { name: "My results" }));
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("closes when the route changes", async () => {
    const { rerender } = renderLayout();
    const button = screen.getByRole("button", { name: "Portal menu" });
    await userEvent.setup().click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    nav.pathname = "/portal/student/fees";
    rerender(
      <PortalLayout user={student} onLogout={vi.fn()}>
        <h1>Page body</h1>
      </PortalLayout>,
    );
    expect(screen.getByRole("button", { name: "Portal menu" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Fees" })).toHaveAttribute("aria-current", "page");
  });

  it("shows who is signed in on the compact bar", () => {
    renderLayout();
    expect(screen.getByText("Testa")).toBeInTheDocument();
  });
});

describe("PortalLayout admin sidebar", () => {
  const admin: User = { id: 9, username: "ADMIN-1", first_name: "Adma", last_name: "Example", email: "", role: "admin" };

  it("shows admin links, grouped like the other portals, and marks Finance on a finance sub-page", () => {
    nav.pathname = "/portal/admin/finance/balances";
    api.getSchoolProfile.mockResolvedValue({ id: 9, username: "ADMIN-1", name: "Adma Example", role: "admin",
      details: { phone: "" } } as unknown as SchoolProfile);
    renderLayout(admin);
    const menu = screen.getByRole("navigation", { name: "Admin portal menu" });
    expect(linkNames(menu)).toEqual([
      "Home", "Users", "Classes", "Terms & results", "Gallery", "Announcements", "Enquiries",
      "Finance reports", "My profile",
    ]);
    const current = within(menu).getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Finance reports"]);
  });
});

// Carried over from the removed admin tab strip (PortalNav.test), now enforced on the shared sidebar.
describe("activeLink", () => {
  const hrefs = ["/portal/admin", "/portal/admin/users", "/portal/admin/finance", "/portal/admin/finance/balances"];

  it("marks the page itself", () => {
    expect(activeLink(hrefs, "/portal/admin/users")).toBe("/portal/admin/users");
  });

  it("marks the deepest link a sub-page belongs to, never the overview as well", () => {
    expect(activeLink(hrefs, "/portal/admin/finance/balances/2026")).toBe("/portal/admin/finance/balances");
    expect(activeLink(hrefs, "/portal/admin/finance/expenses")).toBe("/portal/admin/finance");
  });

  it("keeps the overview for the overview only", () => {
    expect(activeLink(hrefs, "/portal/admin")).toBe("/portal/admin");
    expect(activeLink(hrefs, "/portal/admin/unknown")).toBeNull();
  });

  it("does not treat a shared prefix without a slash as a sub-page", () => {
    expect(activeLink(hrefs, "/portal/admin/usersettings")).toBeNull();
    expect(activeLink(hrefs, "/portal/administrator")).toBeNull();
  });
});
