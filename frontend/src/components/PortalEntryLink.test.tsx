import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logout, tokenStore } from "@/lib/api";
import { PortalEntryLink } from "./PortalEntryLink";

vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a data-next-link {...props}>{children}</a>,
}));

afterEach(() => {
  localStorage.clear();
});

describe("PortalEntryLink", () => {
  it("offers 'Portal login' to a visitor who is not signed in", () => {
    render(<PortalEntryLink className="x" />);
    expect(screen.getByRole("link", { name: "Portal login" })).toHaveAttribute("href", "/login");
  });

  it("enters the portal with a full page load, so the portal's stricter policy applies", () => {
    render(<PortalEntryLink className="x" />);
    const link = screen.getByRole("link", { name: "Portal login" });
    // next/link would swap the page in place and keep the public page's policy.
    expect(link).not.toHaveAttribute("data-next-link");
  });

  it("says 'My portal' when signed in, still via /login (which sends the user to their own portal)", () => {
    tokenStore.set({ access: "a", refresh: "r" });
    render(<PortalEntryLink className="x" />);
    expect(screen.getByRole("link", { name: "My portal" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("link", { name: "Portal login" })).not.toBeInTheDocument();
  });

  it("switches label at once on sign-in and sign-out in this tab", () => {
    render(<PortalEntryLink className="x" />);
    act(() => tokenStore.set({ access: "a", refresh: "r" }));
    expect(screen.getByRole("link", { name: "My portal" })).toBeInTheDocument();
    act(() => logout());
    expect(screen.getByRole("link", { name: "Portal login" })).toBeInTheDocument();
  });

  it("follows a sign-out in another tab (storage event)", () => {
    tokenStore.set({ access: "a", refresh: "r" });
    render(<PortalEntryLink className="x" />);
    act(() => {
      localStorage.clear(); // what the other tab did; this tab only hears "storage"
      window.dispatchEvent(new StorageEvent("storage", { key: "agape.access" }));
    });
    expect(screen.getByRole("link", { name: "Portal login" })).toBeInTheDocument();
  });
});
