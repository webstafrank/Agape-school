import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { about } from "@/content/about";
import { admissions } from "@/content/admissions";
import { siteMenu } from "@/content/navigation";
import { mainNav } from "@/content/site";
import { HOVER_CLOSE_MS, HOVER_OPEN_MS } from "./NavDropdown";
import { SiteHeader } from "./SiteHeader";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

describe("SiteHeader", () => {
  beforeEach(() => {
    pathname.current = "/";
  });

  it("renders every main nav link", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    for (const link of mainNav) {
      expect(within(nav).getByRole("link", { name: link.label })).toHaveAttribute("href", link.href);
    }
  });

  it("marks the current section with aria-current", () => {
    pathname.current = "/academics/primary";
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Academics" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("toggles the mobile menu", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Open menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(within(mobile).getByRole("link", { name: "Admissions" })).toBeInTheDocument();

    // jsdom can't perform real navigations; stop the link's default action.
    const stopNav = (e: Event) => e.preventDefault();
    document.addEventListener("click", stopNav);
    await user.click(within(mobile).getByRole("link", { name: "Admissions" }));
    document.removeEventListener("click", stopNav);
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
  });
});

describe("SiteHeader keyboard support", () => {
  it("Escape closes the mobile menu and returns focus to its button", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const toggle = screen.getByRole("button", { name: "Open menu" });
    await user.click(toggle);
    expect(screen.getByRole("navigation", { name: "Mobile" })).toBeInTheDocument();
    await user.tab();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus();
  });
});

describe("SiteHeader topic menus (desktop)", () => {
  // jsdom can't perform real navigations; stop links' default action.
  const stopNav = (e: Event) => {
    if ((e.target as Element).closest?.("a")) e.preventDefault();
  };
  beforeEach(() => {
    pathname.current = "/";
    document.addEventListener("click", stopNav);
  });
  afterEach(() => document.removeEventListener("click", stopNav));

  const main = () => screen.getByRole("navigation", { name: "Main" });
  const toggle = (label: string) => within(main()).getByRole("button", { name: `${label} topics` });
  const menu = (label: string) => within(main()).getByRole("list", { name: `${label} topics` });
  const isOpen = (label: string) => toggle(label).getAttribute("aria-expanded") === "true";
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("gives every page but Home a topics button, and keeps the label a link to the page", () => {
    render(<SiteHeader />);
    for (const item of siteMenu) {
      expect(within(main()).getByRole("link", { name: item.label })).toHaveAttribute("href", item.href);
      if (item.topics) {
        expect(toggle(item.label)).toHaveAttribute("aria-expanded", "false");
        expect(toggle(item.label)).toHaveAttribute("aria-controls", menu(item.label).id);
      } else {
        expect(within(main()).queryByRole("button", { name: `${item.label} topics` })).toBeNull();
      }
    }
  });

  it("lists each page's topics, linking to the anchors on that page", () => {
    render(<SiteHeader />);
    for (const item of siteMenu.filter((i) => i.topics)) {
      const links = within(menu(item.label)).getAllByRole("link");
      expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
        item.topics!.map((t) => [t.label, t.href]),
      );
    }
  });

  it("opens on mouse hover after a short intent delay and closes after leaving", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.hover(toggle("About"));
    expect(isOpen("About")).toBe(false); // not instantly: a passing pointer shouldn't flash it
    await waitFor(() => expect(isOpen("About")).toBe(true));
    expect(menu("About").parentElement).toHaveAttribute("data-state", "open");

    await user.unhover(toggle("About"));
    await waitFor(() => expect(isOpen("About")).toBe(false));
    expect(menu("About").parentElement).toHaveAttribute("data-state", "closed");
  });

  it("a pointer just passing over an item does not open it", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.hover(toggle("About"));
    await user.unhover(toggle("About"));
    await wait(HOVER_OPEN_MS + 50);
    expect(isOpen("About")).toBe(false);
  });

  it("does not open when a touch pointer enters (touch taps the button instead)", async () => {
    render(<SiteHeader />);
    fireEvent.pointerEnter(toggle("About").closest("li")!, { pointerType: "touch" });
    await wait(HOVER_OPEN_MS + 50);
    expect(isOpen("About")).toBe(false);
  });

  it("toggles with a click and stays open when the mouse leaves", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(toggle("Gallery"));
    expect(isOpen("Gallery")).toBe(true);
    await user.unhover(toggle("Gallery"));
    await wait(HOVER_CLOSE_MS + 50);
    expect(isOpen("Gallery")).toBe(true);
    await user.click(toggle("Gallery"));
    expect(isOpen("Gallery")).toBe(false);
  });

  it("a click on a hover-opened menu keeps it open instead of closing it", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.hover(toggle("Contact"));
    await waitFor(() => expect(isOpen("Contact")).toBe(true));
    await user.click(toggle("Contact"));
    expect(isOpen("Contact")).toBe(true);
    await user.unhover(toggle("Contact"));
    await wait(HOVER_CLOSE_MS + 50);
    expect(isOpen("Contact")).toBe(true);
  });

  it("shows one menu at a time", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(toggle("About"));
    await user.click(toggle("Academics"));
    expect(isOpen("Academics")).toBe(true);
    expect(isOpen("About")).toBe(false);
  });

  it("closes on a click outside, and when a topic is chosen", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(toggle("About"));
    await user.click(document.body);
    expect(isOpen("About")).toBe(false);

    await user.click(toggle("About"));
    await user.click(within(menu("About")).getByRole("link", { name: about.values.heading }));
    expect(isOpen("About")).toBe(false);
  });

  it("closes when the page changes", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SiteHeader />);
    await user.click(toggle("News & Events"));
    expect(isOpen("News & Events")).toBe(true);
    pathname.current = "/news";
    rerender(<SiteHeader />);
    expect(isOpen("News & Events")).toBe(false);
  });

  it("is keyboard operable: ArrowDown opens and focuses, arrows/Home/End move, Escape returns", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const topics = siteMenu.find((i) => i.href === "/about")!.topics!;
    const topic = (i: number) => within(menu("About")).getByRole("link", { name: topics.at(i)!.label });
    toggle("About").focus();

    await user.keyboard("{ArrowDown}");
    expect(isOpen("About")).toBe(true);
    expect(topic(0)).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(topic(1)).toHaveFocus();
    await user.keyboard("{End}");
    expect(topic(-1)).toHaveFocus();
    await user.keyboard("{ArrowDown}"); // wraps to the first
    expect(topic(0)).toHaveFocus();
    await user.keyboard("{ArrowUp}"); // and back to the last
    expect(topic(-1)).toHaveFocus();
    await user.keyboard("{Home}");
    expect(topic(0)).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(isOpen("About")).toBe(false);
    expect(toggle("About")).toHaveFocus();
  });

  it("ArrowDown on the page label opens the menu too", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    within(main()).getByRole("link", { name: "Admissions" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(isOpen("Admissions")).toBe(true);
    expect(within(menu("Admissions")).getByRole("link", { name: admissions.steps.heading })).toHaveFocus();
  });

  it("closes when focus tabs out of the menu", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    toggle("Gallery").focus();
    await user.keyboard("{Enter}");
    expect(isOpen("Gallery")).toBe(true);
    await user.tab(); // Photos
    await user.tab(); // Videos
    await user.tab(); // on to the Contact item
    expect(within(main()).getByRole("link", { name: "Contact" })).toHaveFocus();
    expect(isOpen("Gallery")).toBe(false);
  });
});

describe("SiteHeader topic menus (mobile)", () => {
  beforeEach(() => {
    pathname.current = "/";
  });

  const openMobile = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    return screen.getByRole("navigation", { name: "Mobile" });
  };

  it("collapses topic groups until expanded; the label still links to the page", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const mobile = await openMobile(user);
    expect(within(mobile).getByRole("link", { name: "About" })).toHaveAttribute("href", "/about");

    const expand = within(mobile).getByRole("button", { name: "About topics" });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(within(mobile).queryByRole("link", { name: about.story.heading })).toBeNull();

    await user.click(expand);
    expect(expand).toHaveAttribute("aria-expanded", "true");
    expect(within(mobile).getByRole("link", { name: about.story.heading })).toHaveAttribute("href", "/about#story");
  });

  it("starts with the current section's topics expanded", async () => {
    pathname.current = "/academics/primary";
    const user = userEvent.setup();
    render(<SiteHeader />);
    const mobile = await openMobile(user);
    expect(within(mobile).getByRole("button", { name: "Academics topics" })).toHaveAttribute("aria-expanded", "true");
    expect(within(mobile).getByRole("button", { name: "About topics" })).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the menu when a topic is chosen", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const mobile = await openMobile(user);
    await user.click(within(mobile).getByRole("button", { name: "Contact topics" }));
    const stopNav = (e: Event) => e.preventDefault();
    document.addEventListener("click", stopNav);
    await user.click(within(mobile).getByRole("link", { name: "Find us" }));
    document.removeEventListener("click", stopNav);
    expect(screen.queryByRole("navigation", { name: "Mobile" })).not.toBeInTheDocument();
  });
});
