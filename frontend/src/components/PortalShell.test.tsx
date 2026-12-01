import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type User } from "@/lib/api";
import { registerUnsavedWork } from "@/lib/leaveGuard";
import { PortalShell, usePortalUser } from "./PortalShell";

/** Minimal portal page: proves the signed-in user reaches the children. */
function Greeting() {
  return <h1>Welcome, {usePortalUser().first_name}</h1>;
}

// Next's router object is stable across renders; the mock must be too.
const nav = vi.hoisted(() => {
  const replace = vi.fn();
  return { replace, router: { replace }, pathname: "/portal/student" };
});
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => nav.pathname,
}));

const api = vi.hoisted(() => ({ getMe: vi.fn(), isLoggedIn: vi.fn(), logout: vi.fn(), getSchoolProfile: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));

const student: User = { id: 1, username: "ADM001", first_name: "Testa", last_name: "Pupil", email: "", role: "student" };

beforeEach(() => {
  nav.replace.mockReset();
  nav.pathname = "/portal/student";
  Object.values(api).forEach((fn) => fn.mockReset());
  api.isLoggedIn.mockReturnValue(true);
  api.getSchoolProfile.mockResolvedValue({ id: 1, username: "ADM001", name: "Testa Pupil", role: "student", school_class: null });
});

function renderStudentPortal() {
  return render(
    <PortalShell role="student">
      <Greeting />
    </PortalShell>,
  );
}

describe("PortalShell", () => {
  it("redirects signed-out visitors to login and remembers where they were going", async () => {
    api.isLoggedIn.mockReturnValue(false);
    renderStudentPortal();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fportal%2Fstudent"));
    expect(api.getMe).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Welcome/ })).not.toBeInTheDocument();
  });

  it("shows the dashboard to a user with the matching role", async () => {
    api.getMe.mockResolvedValueOnce(student);
    renderStudentPortal();
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome, Testa" })).toBeInTheDocument();
    expect(screen.getByText("Testa Pupil")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it.each(["staff", "admin"] as const)("sends a %s away from the student portal to their own", async (role) => {
    api.getMe.mockResolvedValueOnce({ ...student, role });
    renderStudentPortal();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/portal/${role}`));
    expect(screen.queryByRole("heading", { name: /Welcome/ })).not.toBeInTheDocument();
  });

  it("signs out and asks to log in again when the session has expired", async () => {
    api.getMe.mockRejectedValueOnce(new ApiError(401, {}));
    renderStudentPortal();
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fportal%2Fstudent&reason=expired"),
    );
    expect(api.logout).toHaveBeenCalled();
  });

  it("offers a retry if the server can't be reached", async () => {
    api.getMe.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(student);
    renderStudentPortal();
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the school server");
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Testa" })).toBeInTheDocument();
  });

  it("logs out", async () => {
    api.getMe.mockResolvedValueOnce(student);
    renderStudentPortal();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Log out" }));
    expect(api.logout).toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith("/login");
  });

  it("asks before logging out over unsaved work, and stays signed in if cancelled", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const off = registerUnsavedWork(() => true); // e.g. a results table with typed scores
    api.getMe.mockResolvedValueOnce(student);
    renderStudentPortal();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Log out" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.logout).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Log out" }));
    expect(api.logout).toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith("/login");
    off();
    confirm.mockRestore();
  });

  it("wraps student and staff pages in the sidebar layout", async () => {
    api.getMe.mockResolvedValueOnce(student);
    renderStudentPortal();
    expect(await screen.findByRole("navigation", { name: "Student portal menu" })).toBeInTheDocument();
    expect(screen.queryByText("Signed in as")).not.toBeInTheDocument();
  });

  it("keeps the admin portal's signed-in bar (no sidebar)", async () => {
    nav.pathname = "/portal/admin";
    api.getMe.mockResolvedValueOnce({ ...student, role: "admin" });
    render(
      <PortalShell role="admin">
        <Greeting />
      </PortalShell>,
    );
    expect(await screen.findByRole("heading", { name: "Welcome, Testa" })).toBeInTheDocument();
    expect(screen.getByText("Signed in as")).toBeInTheDocument();
    // Reachable on a phone, where "My profile" is the last, off-screen admin tab.
    expect(screen.getByRole("link", { name: "My profile" })).toHaveAttribute("href", "/portal/admin/profile");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(api.getSchoolProfile).not.toHaveBeenCalled();
  });

  it("does not re-check sign-in when moving between pages", async () => {
    api.getMe.mockResolvedValueOnce(student);
    const { rerender } = renderStudentPortal();
    await screen.findByRole("heading", { name: "Welcome, Testa" });
    nav.pathname = "/portal/student/results";
    rerender(
      <PortalShell role="student">
        <Greeting />
      </PortalShell>,
    );
    expect(screen.getByRole("heading", { name: "Welcome, Testa" })).toBeInTheDocument();
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });

  it("sends a later sign-in back to the page the user is on now, not the first one opened", async () => {
    // Server unreachable on arrival at the home page; the user then moves to Results and retries
    // after their session has expired. `next=` must point at Results.
    api.getMe.mockRejectedValueOnce(new TypeError("fetch failed")).mockRejectedValueOnce(new ApiError(401, {}));
    const { rerender } = renderStudentPortal();
    await screen.findByRole("alert");
    nav.pathname = "/portal/student/results";
    rerender(
      <PortalShell role="student">
        <Greeting />
      </PortalShell>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fportal%2Fstudent%2Fresults&reason=expired"),
    );
    expect(api.getMe).toHaveBeenCalledTimes(2); // the path change itself did not trigger a re-check
  });
});
