import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SchoolProfile, User } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { BursarDashboard } from "./BursarDashboard";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal/bursar", useRouter: () => ({ replace: vi.fn() }) }));

const bursar: User = { id: 5, username: "BURSAR-1", first_name: "Bursara", last_name: "Example", email: "", role: "bursar" };
vi.mock("./PortalShell", () => ({ usePortalUser: () => bursar }));

const api = vi.hoisted(() => ({ getSchoolProfile: vi.fn(), getAnnouncements: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));

const PROFILE: SchoolProfile = {
  id: 5, username: "BURSAR-1", name: "Bursara Example", role: "bursar", email: "bursar@example.invalid",
  details: { staff_number: "EMP-0007", phone: "0700 000 007" },
};

beforeEach(() => {
  api.getSchoolProfile.mockReset();
  api.getSchoolProfile.mockResolvedValue(PROFILE);
  api.getAnnouncements.mockReset();
  api.getAnnouncements.mockResolvedValue([
    { id: 2, title: "Fees due Friday", body: "", school_class: null, class_name: null, author_name: "Office", is_mine: false,
      published_at: "2026-11-19T07:00:00Z", updated_at: "2026-11-19T07:00:00Z" },
  ]);
});

describe("BursarDashboard", () => {
  it("greets the bursar in the bursar portal, never as a student or teacher", async () => {
    render(<BursarDashboard />);
    expect(screen.getByText("Bursar portal")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Welcome, Bursara" })).toBeInTheDocument();
    const summary = screen.getByRole("region", { name: "Your details" });
    expect(await within(summary).findByText("Finance office")).toBeInTheDocument();
    expect(within(summary).getByText("Staff number:", { selector: "dt" }).nextElementSibling).toHaveTextContent("EMP-0007");
    expect(within(summary).getByText("Phone:", { selector: "dt" }).nextElementSibling).toHaveTextContent("0700 000 007");
    expect(within(summary).getByText("Staff ID")).toBeInTheDocument();
    expect(within(summary).getByRole("link", { name: /My profile/ })).toHaveAttribute("href", "/portal/bursar/profile");
    expect(screen.queryByText(/Admission no\.|Not placed in a class|Class teacher/)).not.toBeInTheDocument();
  });

  it("offers only what a bursar can do today, with live hints", async () => {
    render(<BursarDashboard />);
    const actions = screen.getByRole("region", { name: "What you can do" });
    const tiles = within(actions).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(tiles).toEqual(["Announcements", "My profile & password"]);
    expect(within(actions).getByRole("link", { name: "Announcements" })).toHaveAttribute("href", "/portal/bursar/announcements");
    expect(within(actions).getByRole("link", { name: "My profile & password" })).toHaveAttribute("href", "/portal/bursar/profile");
    expect(within(actions).queryByRole("link", { name: /results|Timetable|Post an announcement/i })).not.toBeInTheDocument();
    expect(await within(actions).findByText("Staff ID BURSAR-1")).toBeInTheDocument();
  });

  it("nudges a bursar with no phone on file to add one", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...PROFILE, details: { staff_number: "", phone: "" } });
    render(<BursarDashboard />);
    const profile = screen.getByRole("link", { name: "My profile & password" }).closest("li")!;
    expect(await within(profile).findByText("Add your phone number")).toBeInTheDocument();
  });

  it("shows school-wide announcements and links to the full list", async () => {
    render(<BursarDashboard />);
    const card = screen.getByRole("region", { name: "Latest announcements" });
    expect(await within(card).findByText("Fees due Friday")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /announcements/i })).toHaveAttribute("href", "/portal/bursar/announcements");
  });

  it("keeps working when announcements fail to load", async () => {
    api.getAnnouncements.mockRejectedValue(new TypeError("fetch failed"));
    render(<BursarDashboard />);
    const actions = screen.getByRole("region", { name: "What you can do" });
    const tile = within(actions).getByRole("link", { name: "Announcements" }).closest("li")!;
    expect(await within(tile).findByText("Couldn't load")).toBeInTheDocument();
    expect(await screen.findByText("Finance office")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<BursarDashboard />);
    await screen.findByText("Fees due Friday");
    await expectNoA11yViolations(container);
  });
});
