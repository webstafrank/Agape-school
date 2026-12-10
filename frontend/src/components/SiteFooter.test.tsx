import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./SiteFooter";
import { ctaOnDark } from "@/lib/styles";

describe("SiteFooter", () => {
  it("shows the school motto", () => {
    render(<SiteFooter />);
    expect(screen.getAllByText(/Your future is here/).length).toBeGreaterThan(0);
  });

  it("draws the portal button with the site's one on-dark button recipe (same as the hero's)", () => {
    render(<SiteFooter />);
    const portal = screen.getByRole("link", { name: /portal/i });
    for (const cls of ctaOnDark.split(" ")) expect(portal.className.split(" ")).toContain(cls);
  });

  it("links to contact details and footer navigation", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("navigation", { name: "Footer" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /@/ })).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
  });
});
