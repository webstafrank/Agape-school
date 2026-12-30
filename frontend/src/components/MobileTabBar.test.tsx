import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { menuCopy, siteMenu, tabBar } from "@/content/navigation";
import { mainNav, site } from "@/content/site";
import { SiteHeader } from "./SiteHeader";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

const bar = () => screen.getByRole("navigation", { name: menuCopy.tabBarLabel });
const menuTab = () => within(bar()).getByRole("button", { name: menuCopy.tabMenu });
const menu = () => screen.queryByRole("navigation", { name: "Mobile" });

describe("Phone tab bar", () => {
  beforeEach(() => {
    pathname.current = "/";
  });

  it("links to real pages of the site, plus a Menu tab, five tabs at most", () => {
    render(<SiteHeader />);
    const links = within(bar()).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(tabBar.map((t) => t.href));
    for (const tab of tabBar) expect(mainNav.map((l) => l.href)).toContain(tab.href);
    expect(links.length + 1).toBeLessThanOrEqual(5);
  });

  it("is for phones only, and its height is reserved at the end of the page", () => {
    render(<SiteHeader />);
    expect(bar().className).toContain("md:hidden");
    expect(bar().className).toContain("fixed");
    expect(bar()).toHaveAttribute("data-tab-bar"); // globals.css pads the body when this is present
  });

  it("marks the current page, including pages under it", () => {
    pathname.current = "/academics/primary";
    render(<SiteHeader />);
    expect(within(bar()).getByRole("link", { name: "Academics" })).toHaveAttribute("aria-current", "page");
    expect(within(bar()).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("is absent in the portals, which have their own menu; the header button takes over there", () => {
    pathname.current = "/portal/student";
    render(<SiteHeader />);
    expect(screen.queryByRole("navigation", { name: menuCopy.tabBarLabel })).toBeNull();
    expect(screen.getByRole("button", { name: "Open menu" }).className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it("opens the full menu: every page, the portal, and tap-to-call", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(menuTab());
    expect(menuTab()).toHaveAttribute("aria-expanded", "true");
    for (const item of siteMenu) expect(within(menu()!).getByRole("link", { name: item.label })).toHaveAttribute("href", item.href);
    expect(within(menu()!).getByRole("link", { name: /portal/i })).toHaveAttribute("href", "/login");
    expect(within(menu()!).getByRole("link", { name: menuCopy.call })).toHaveAttribute("href", `tel:${site.contact.phone.replace(/\s/g, "")}`);
  });

  it("moves focus into the menu, holds the page still, and gives both back on Escape", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(menuTab());
    expect(menu()).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(menu()).toBeNull();
    expect(menuTab()).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("closes the menu when a tab is tapped, even the tab of the page you are on", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(menuTab());
    const stop = (e: Event) => e.preventDefault(); // jsdom can't navigate
    document.addEventListener("click", stop);
    await user.click(within(bar()).getByRole("link", { name: "Home" }));
    document.removeEventListener("click", stop);
    expect(menu()).toBeNull();
  });
});
