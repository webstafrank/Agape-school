import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminPortal } from "@/content/portal";
import { PortalNav } from "./PortalNav";

let pathname = "/portal/admin";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const current = () => screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent);

beforeEach(() => {
  pathname = "/portal/admin";
});

describe("PortalNav", () => {
  it("marks the page itself", () => {
    pathname = "/portal/admin/finance";
    render(<PortalNav links={adminPortal.nav} label="Admin portal" />);
    expect(current()).toEqual(["Finance"]);
  });

  it("marks the deepest section a sub-page belongs to, never the overview as well", () => {
    pathname = "/portal/admin/finance/balances";
    render(<PortalNav links={adminPortal.nav} label="Admin portal" />);
    expect(current()).toEqual(["Finance"]);
  });

  it("keeps the overview for the overview only, and ignores look-alike paths", () => {
    render(<PortalNav links={adminPortal.nav} label="Admin portal" />);
    expect(current()).toEqual(["Overview"]);
  });

  it("does not treat a shared prefix without a slash as a sub-page", () => {
    pathname = "/portal/admin/financeX";
    render(<PortalNav links={adminPortal.nav} label="Admin portal" />);
    expect(current()).toEqual(["Overview"]);
  });
});
