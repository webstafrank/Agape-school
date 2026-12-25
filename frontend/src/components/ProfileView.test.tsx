import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type SchoolProfile } from "@/lib/api";
import { expectNoA11yViolations } from "@/test/axe";
import { ProfileView } from "./ProfileView";

const api = vi.hoisted(() => ({ getSchoolProfile: vi.fn(), changePassword: vi.fn(), updateMyContact: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));

const STUDENT: SchoolProfile = {
  id: 1, username: "TEST-A", name: "Testa Example", role: "student", first_name: "Testa", last_name: "Example", email: "",
  school_class: { id: 1, name: "Grade 5 Demo", grade: "grade-5", grade_label: "Grade 5", section: "primary", year: 2026,
                  class_teacher_name: "Tutor Example" },
  details: { date_of_birth: "2016-03-09", guardian_name: "Guardian Example", guardian_phone: "0700 000 001" },
};
const STAFF: SchoolProfile = {
  id: 9, username: "STAFF-T", name: "Tutor Example", role: "staff", email: "tutor@example.invalid",
  assignments: [
    { id: 1, school_class: 1, class_name: "Grade 5 Demo", subject: 1, subject_name: "Mathematics" },
    { id: 2, school_class: 1, class_name: "Grade 5 Demo", subject: 2, subject_name: "Science" },
    { id: 3, school_class: 2, class_name: "Grade 8 Demo", subject: 1, subject_name: "Mathematics" },
  ],
  class_teacher_of: [{ id: 1, name: "Grade 5 Demo" }],
  details: { staff_number: "TSC-0001", phone: "" },
};

const ADMIN: SchoolProfile = {
  id: 3, username: "ADMIN-1", name: "Office Example", role: "admin", email: "office@example.invalid",
  date_joined: "2025-09-01T08:00:00Z", last_login: "2026-11-30T07:30:00Z", details: { phone: "0700 000 003" },
};

const BURSAR: SchoolProfile = {
  id: 5, username: "BURSAR-1", name: "Bursara Example", role: "bursar", email: "bursar@example.invalid",
  date_joined: "2026-01-05T08:00:00Z", details: { staff_number: "EMP-0007", phone: "0700 000 007" },
};

const row = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;
/** Resolves once the profile has loaded (the identity header is its first section). */
const ready = () => screen.findByRole("region", { name: "Profile summary" });

beforeEach(() => {
  api.getSchoolProfile.mockReset();
  api.changePassword.mockReset();
  api.updateMyContact.mockReset();
});

describe("ProfileView", () => {
  it("shows a pupil's own details, class and guardian, with no edit controls", async () => {
    api.getSchoolProfile.mockResolvedValue(STUDENT);
    render(<ProfileView />);
    expect(await ready()).toHaveTextContent("Testa Example");
    expect(row("Admission no.")).toHaveTextContent("TEST-A");
    expect(row("Date of birth")).toHaveTextContent("9 March 2016");
    expect(row("Class")).toHaveTextContent("Grade 5 Demo");
    expect(row("Section")).toHaveTextContent("Primary");
    expect(row("Class teacher")).toHaveTextContent("Tutor Example");
    expect(row("Phone")).toHaveTextContent("0700 000 001");
    expect(screen.getByRole("note")).toHaveTextContent("Only the school office can change these details");
    // The only form on the page is the password change: no editable text fields for details.
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    // Each password box has its own Show button; nothing else on the page is a control.
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Show password", "Show password", "Show password", "Change password"]);
    expect(screen.queryByText("Staff number (TSC)")).not.toBeInTheDocument();
  });

  it("says 'Not recorded' for missing details and handles no class", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...STUDENT, school_class: null,
      details: { date_of_birth: null, guardian_name: "", guardian_phone: "" } });
    render(<ProfileView />);
    expect(await screen.findByText(/haven't been placed in a class/)).toBeInTheDocument();
    expect(row("Date of birth")).toHaveTextContent("Not recorded");
    expect(row("Name")).toHaveTextContent("Not recorded");
  });

  it("shows staff details and what they teach, grouped by class", async () => {
    api.getSchoolProfile.mockResolvedValue(STAFF);
    render(<ProfileView />);
    expect(await ready()).toHaveTextContent("Tutor Example");
    expect(row("Staff ID")).toHaveTextContent("STAFF-T");
    expect(row("Staff number (TSC)")).toHaveTextContent("TSC-0001");
    expect(row("Phone")).toHaveTextContent("Not recorded");
    const teaching = screen.getByRole("region", { name: "What I teach" });
    expect(within(teaching).getByText(/Class teacher of/).parentElement).toHaveTextContent("Grade 5 Demo");
    const g5 = within(teaching).getByRole("heading", { name: "Grade 5 Demo" }).parentElement!;
    expect(g5).toHaveTextContent("Mathematics, Science");
    expect(within(teaching).getByRole("heading", { name: "Grade 8 Demo" })).toBeInTheDocument();
    expect(screen.queryByText("Date of birth")).not.toBeInTheDocument();
  });

  it("tells staff with no assignments to ask an administrator", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...STAFF, assignments: [], class_teacher_of: [] });
    render(<ProfileView />);
    expect(await screen.findByText(/haven't been assigned any classes/)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    api.getSchoolProfile.mockResolvedValue(STAFF);
    const { container } = render(<ProfileView />);
    await ready();
    await expectNoA11yViolations(container);
  });
});

describe("ChangePasswordForm (inside ProfileView)", () => {
  async function setup() {
    api.getSchoolProfile.mockResolvedValue(STUDENT);
    const u = userEvent.setup();
    render(<ProfileView />);
    await ready();
    const fill = async (current: string, next: string, confirm = next) => {
      if (current) await u.type(screen.getByLabelText("Current password"), current);
      if (next) await u.type(screen.getByLabelText("New password"), next);
      if (confirm) await u.type(screen.getByLabelText("Type the new password again"), confirm);
      await u.click(screen.getByRole("button", { name: "Change password" }));
    };
    return { u, fill };
  }

  it("captions each password box and shows or hides each one on its own", async () => {
    const { u } = await setup();
    expect(screen.getByLabelText("Current password")).toHaveAccessibleDescription("The password you use to sign in now.");
    expect(screen.getByLabelText("New password")).toHaveAccessibleDescription("At least 8 characters, not all numbers, not a common password, and not like your name.");
    expect(screen.getByLabelText("Type the new password again")).toHaveAccessibleDescription(/catch typing mistakes/);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    const toggles = screen.getAllByRole("button", { name: "Show password" });
    expect(toggles.map((b) => b.getAttribute("aria-controls"))).toEqual(
      ["Current password", "New password", "Type the new password again"].map((l) => screen.getByLabelText(l).id),
    );
    await u.click(toggles[1]);
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Current password")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("Type the new password again")).toHaveAttribute("type", "password");
  });

  it("is a POST form so passwords never land in the URL", async () => {
    await setup();
    expect(screen.getByRole("button", { name: "Change password" }).closest("form")).toHaveAttribute("method", "post");
  });

  it("changes the password and clears the fields", async () => {
    api.changePassword.mockResolvedValueOnce({ detail: "Password changed." });
    const { fill } = await setup();
    await fill("old-pass-1", "Blue-Heron-Valley-42");
    expect(api.changePassword).toHaveBeenCalledWith({ current_password: "old-pass-1", new_password: "Blue-Heron-Valley-42" });
    expect(await screen.findByText(/Password changed/)).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it.each([
    ["", "Blue-Heron-Valley-42", undefined, "Current password", "Enter your current password."],
    ["old", "short", undefined, "New password", "at least 8 characters"],
    ["old", "Blue-Heron-Valley-42", "Blue-Heron-Valley-43", "Type the new password again", "don't match"],
  ])("checks before sending (current=%j new=%j)", async (current, next, confirm, field, message) => {
    const { fill } = await setup();
    await fill(current, next, confirm ?? next);
    expect(api.changePassword).not.toHaveBeenCalled();
    const input = screen.getByLabelText(field);
    expect(input).toHaveAttribute("aria-invalid", "true");
    // The error itself is rendered and is the last part of the description, after the caption.
    expect(document.getElementById(`${input.id}-error`)).toHaveTextContent(message);
    expect(input.getAttribute("aria-describedby")).toBe(`${input.id}-hint ${input.id}-error`);
  });

  it("puts the server's reasons on the right fields", async () => {
    api.changePassword.mockRejectedValueOnce(new ApiError(400, {
      current_password: ["That isn't your current password."],
      new_password: ["This password is too common."],
    }));
    const { fill } = await setup();
    await fill("wrong", "password123");
    const current = screen.getByLabelText("Current password");
    expect(current).toHaveAttribute("aria-invalid", "true");
    expect(await screen.findByText("That isn't your current password.")).toBeInTheDocument();
    expect(screen.getByText("This password is too common.")).toBeInTheDocument();
    expect(current).toHaveValue("wrong"); // nothing typed is lost
  });

  it("explains throttling and network failures", async () => {
    api.changePassword.mockRejectedValueOnce(new ApiError(429, { detail: "Request was throttled. Expected available in 30 seconds." }));
    const { fill } = await setup();
    await fill("old-pass-1", "Blue-Heron-Valley-42");
    // The form's own status line (each password box also has an empty one for Show/Hide).
    expect(await screen.findByText(/throttled/)).toHaveAttribute("role", "status");
  });
});

describe("Profile header", () => {
  it("shows initials, name, role badge, ID and class for a pupil", async () => {
    api.getSchoolProfile.mockResolvedValue({ ...STUDENT, date_joined: "2024-01-08T08:00:00Z" });
    render(<ProfileView />);
    const header = await ready();
    expect(header).toHaveTextContent("TE");
    expect(header).toHaveTextContent("Testa Example");
    expect(within(header).getByText("Student")).toBeInTheDocument();
    expect(header).toHaveTextContent("Admission no. TEST-A");
    expect(header).toHaveTextContent("Grade 5 Demo · Grade 5");
    expect(header).toHaveTextContent("Member since 8 January 2024");
  });

  it("says when a pupil has no class yet, and names a class teacher's class", async () => {
    api.getSchoolProfile.mockResolvedValueOnce({ ...STUDENT, school_class: null });
    const { unmount } = render(<ProfileView />);
    expect(await ready()).toHaveTextContent("Not placed in a class yet");
    unmount();
    api.getSchoolProfile.mockResolvedValueOnce(STAFF);
    render(<ProfileView />);
    const header = await ready();
    expect(within(header).getByText("Teacher")).toBeInTheDocument();
    expect(header).toHaveTextContent("Class teacher, Grade 5 Demo");
  });
});

describe("Contact details (staff and admins edit their own)", () => {
  async function openEditor(profile: SchoolProfile = STAFF) {
    api.getSchoolProfile.mockResolvedValue(profile);
    const u = userEvent.setup();
    render(<ProfileView />);
    await ready();
    await u.click(screen.getByRole("button", { name: "Edit contact details" }));
    const form = screen.getByRole("form", { name: "Contact details" });
    return { u, form, email: within(form).getByLabelText("Email"), phone: within(form).getByLabelText(/^Phone/) };
  }

  it("pupils get no way to edit their details", async () => {
    api.getSchoolProfile.mockResolvedValue(STUDENT);
    render(<ProfileView />);
    await ready();
    expect(screen.queryByRole("button", { name: "Edit contact details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Contact details" })).not.toBeInTheDocument();
  });

  it("opens with the current values, focused, as a POST form", async () => {
    const { form, email, phone } = await openEditor();
    expect(form).toHaveAttribute("method", "post");
    expect(email).toHaveValue("tutor@example.invalid");
    expect(phone).toHaveValue("");
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(email).toHaveAccessibleDescription("Where the school can email you, written like name@example.com.");
    expect(phone).toHaveAttribute("type", "tel");
    await vi.waitFor(() => expect(email).toHaveFocus());
  });

  it("never moves focus late, so what is typed right after opening lands in the right box", async () => {
    // A slow device: animation frames held back until after the typing (failed on CI, 2026-12-25).
    const held: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => held.push(cb));
    try {
      const { u, email, phone } = await openEditor();
      expect(email).toHaveFocus();
      await u.type(phone, "0712");
      held.forEach((cb) => cb(0));
      expect(phone).toHaveFocus();
      await u.keyboard(" 345 678");
      expect(phone).toHaveValue("0712 345 678");
      expect(email).toHaveValue("tutor@example.invalid");
    } finally {
      raf.mockRestore();
    }
  });

  it("sends only what changed, tidied, and shows the saved values at once", async () => {
    api.updateMyContact.mockResolvedValueOnce({ ...STAFF, details: { staff_number: "TSC-0001", phone: "0712 345 678" } });
    const { u, phone } = await openEditor();
    await u.type(phone, "  0712   345 678 ");
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(api.updateMyContact).toHaveBeenCalledWith({ phone: "0712 345 678" });
    expect(await screen.findByText("Contact details saved.")).toBeInTheDocument();
    expect(row("Phone")).toHaveTextContent("0712 345 678");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Edit contact details" })).toHaveFocus());
    expect(api.getSchoolProfile).toHaveBeenCalledTimes(2); // the page's profile refreshes behind it
  });

  it("announces the result in one live region that stays on the page across edit and view", async () => {
    api.updateMyContact.mockResolvedValueOnce({ ...STAFF, details: { staff_number: "TSC-0001", phone: "0712 345 678" } });
    const { u, phone } = await openEditor();
    const card = screen.getByRole("region", { name: "Contact details" });
    const live = within(card).getByRole("status");
    expect(live).toHaveTextContent(/^$/);
    // jsdom ignores CSS, so guard the class: a hidden (display:none) empty region is not in the
    // accessibility tree, and text arriving with it is often not announced.
    expect(live.className).not.toMatch(/(^|\s)(empty:)?hidden(\s|$)/);
    await u.type(phone, "0712 345 678");
    await u.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(live).toHaveTextContent("Contact details saved."));
    expect(within(card).getByRole("status")).toBe(live); // same element: screen readers hear the change
  });

  it("moves focus to the first field with an error", async () => {
    const { u, email, phone } = await openEditor();
    await u.type(phone, "call me");
    await u.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(phone).toHaveFocus());
    expect(email).not.toHaveAttribute("aria-invalid");
  });

  it("moves focus to the field the server rejected", async () => {
    api.updateMyContact.mockRejectedValueOnce(new ApiError(400, { phone: ["Enter a valid phone number."] }));
    const { u, phone } = await openEditor();
    await u.type(phone, "0712 345 678");
    await u.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(phone).toHaveFocus());
    expect(phone).toHaveAttribute("aria-invalid", "true");
  });

  it("does not call the server when nothing changed", async () => {
    const { u } = await openEditor();
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(api.updateMyContact).not.toHaveBeenCalled();
    expect(await screen.findByText(/Nothing to save/)).toBeInTheDocument();
  });

  it.each([
    ["Email", "not-an-email", "valid email address"],
    [/^Phone/, "call me maybe", "digits only"],
  ])("checks %s before sending", async (label, value, message) => {
    const { u, form } = await openEditor();
    const input = within(form).getByLabelText(label);
    await u.clear(input);
    await u.type(input, value);
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(api.updateMyContact).not.toHaveBeenCalled();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" "))
      .toContain(message);
  });

  it("puts the server's reasons on the right field and keeps what was typed", async () => {
    api.updateMyContact.mockRejectedValueOnce(new ApiError(400, { email: ["Enter a valid email address."] }));
    const { u, email } = await openEditor();
    await u.clear(email);
    await u.type(email, "me@example.c0m");
    await u.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveValue("me@example.c0m");
  });

  it("explains other failures without leaving the form", async () => {
    api.updateMyContact.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { u, phone } = await openEditor();
    await u.type(phone, "0712 345 678");
    await u.click(screen.getByRole("button", { name: "Save" }));
    const card = screen.getByRole("region", { name: "Contact details" });
    await vi.waitFor(() => expect(within(card).getByRole("status")).not.toHaveTextContent(/^$/));
    expect(screen.getByRole("form", { name: "Contact details" })).toBeInTheDocument();
    expect(phone).toHaveValue("0712 345 678");
  });

  it("Cancel discards edits and returns focus to the Edit button", async () => {
    const { u, email } = await openEditor();
    await u.clear(email);
    await u.type(email, "other@example.invalid");
    await u.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.updateMyContact).not.toHaveBeenCalled();
    expect(row("Email")).toHaveTextContent("tutor@example.invalid");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Edit contact details" })).toHaveFocus());
  });

  it("admins see their account and can edit their contact details too", async () => {
    const { form } = await openEditor(ADMIN);
    expect(within(form).getByLabelText(/^Phone/)).toHaveValue("0700 000 003");
    expect(screen.getByRole("heading", { name: "Personal details" })).toBeInTheDocument();
    expect(row("Username")).toHaveTextContent("ADMIN-1");
    // JWT sign-in never records last_login, so the page must not claim "Not recorded" for it.
    expect(screen.queryByText("Last signed in")).not.toBeInTheDocument();
    expect(within(await ready()).getByText("Administrator")).toBeInTheDocument();
  });

  it("the bursar sees their office details and can edit their own contact details", async () => {
    const { form } = await openEditor(BURSAR);
    expect(within(form).getByLabelText(/^Phone/)).toHaveValue("0700 000 007");
    expect(within(form).getByLabelText("Email")).toHaveValue("bursar@example.invalid");
    expect(row("Staff ID")).toHaveTextContent("BURSAR-1");
    expect(row("Staff number")).toHaveTextContent("EMP-0007");
    expect(screen.getByRole("note")).toHaveTextContent("staff number are kept by the school office");
    const header = await ready();
    expect(within(header).getByText("Bursar")).toBeInTheDocument();
    expect(within(header).getByText("Finance office")).toBeInTheDocument();
    expect(screen.queryByText(/guardian|What I teach|Admission no\./i)).not.toBeInTheDocument();
  });

  it("has no accessibility violations while editing", async () => {
    const { form } = await openEditor();
    await expectNoA11yViolations(form.closest("div.grid") as HTMLElement);
  });
});
