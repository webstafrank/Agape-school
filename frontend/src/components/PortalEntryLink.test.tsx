import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { logout, tokenStore } from "@/lib/api";
import { PortalEntryLink } from "./PortalEntryLink";

afterEach(() => {
  localStorage.clear();
});

describe("PortalEntryLink", () => {
  it("offers 'Portal login' to a visitor who is not signed in", () => {
    render(<PortalEntryLink className="x" />);
    expect(screen.getByRole("link", { name: "Portal login" })).toHaveAttribute("href", "/login");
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
