import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { about } from "@/content/about";
import { admissions } from "@/content/admissions";
import { siteMenu } from "@/content/navigation";
import { mainNav, site } from "@/content/site";
import { HOVER_CLOSE_MS, HOVER_INTENT_MS, HOVER_INTENT_PX } from "./NavDropdown";
import { SiteHeader, SOLID_AFTER_PX } from "./SiteHeader";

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

  it("spans the full width: the name at the left gutter, the links and portal button at the right", () => {
    render(<SiteHeader />);
    const bar = screen.getByRole("navigation", { name: "Main" }).parentElement!;
    expect(bar).toContainElement(screen.getByRole("link", { name: site.name }));
    expect(bar.className).toContain("justify-between");
    expect(bar.className).toContain("w-full");
    expect(bar.className).not.toMatch(/max-w-/);
  });

  it("shows the school crest top left as the home link, named for screen readers", () => {
    render(<SiteHeader />);
    const home = screen.getByRole("link", { name: site.name });
    expect(home).toHaveAttribute("href", "/");
    const logo = within(home).getByRole("img", { name: site.name });
    expect(logo).toHaveAttribute("src", site.logo.src);
    expect(logo).toHaveAttribute("width", String(site.logo.width));
    expect(logo).toHaveAttribute("height", String(site.logo.height));
    // The crest replaces the text: no visible name beside it.
    expect(home.textContent).toBe("");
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

describe("SiteHeader over the home hero", () => {
  const header = () => screen.getByRole("banner");
  const isOverlay = () => header().hasAttribute("data-overlay");
  const scrollTo = (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    fireEvent.scroll(window);
  };

  beforeEach(() => {
    pathname.current = "/";
    scrollTo(0);
  });
  afterEach(() => scrollTo(0));

  it("is transparent at the top of the home page and solid once scrolled", () => {
    render(<SiteHeader />);
    expect(isOverlay()).toBe(true);
    scrollTo(SOLID_AFTER_PX + 1);
    expect(isOverlay()).toBe(false);
    scrollTo(0);
    expect(isOverlay()).toBe(true);
  });

  it("hides its small crest below lg while over the home hero (the hero shows it large), and brings it back on scroll, menu or other pages", async () => {
    const crest = () => header().querySelector("[data-header-crest]")!;
    const hidden = () => crest().classList.contains("max-lg:invisible") && crest().classList.contains("max-lg:opacity-0");
    const user = userEvent.setup();
    const { unmount } = render(<SiteHeader />);
    expect(hidden()).toBe(true);
    // Only below lg: from lg the hero crest sits far right, so the header keeps its copy.
    expect(crest().className).not.toMatch(/(^|\s)(invisible|opacity-0)(\s|$)/);
    expect(crest()).toHaveClass("motion-reduce:transition-none");
    scrollTo(SOLID_AFTER_PX + 1);
    expect(hidden()).toBe(false);
    scrollTo(0);
    expect(hidden()).toBe(true);
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    expect(hidden()).toBe(false);
    unmount();
    pathname.current = "/about";
    render(<SiteHeader />);
    expect(hidden()).toBe(false);
  });

  it("is solid on every other page, even at the top", () => {
    pathname.current = "/about";
    render(<SiteHeader />);
    expect(isOverlay()).toBe(false);
  });

  it("turns solid while the mobile menu is open", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    expect(isOverlay()).toBe(false);
    await user.click(screen.getByRole("button", { name: "Close menu" }));
    expect(isOverlay()).toBe(true);
  });

  it("is exactly 4rem tall (the hero pulls itself up by that much) and fades without motion when reduced", () => {
    render(<SiteHeader />);
    const bar = within(header()).getByRole("link", { name: "Sindo Agape Education Center" }).parentElement!;
    expect(bar.className).toMatch(/(^|\s)h-16(\s|$)/);
    const layers = [...header().querySelectorAll(':scope > [aria-hidden="true"]')];
    expect(layers).toHaveLength(2); // the scrim and the solid bar crossfade
    for (const layer of layers) expect(layer.className).toContain("motion-reduce:transition-none");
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
    await wait(HOVER_INTENT_MS * 2);
    expect(isOpen("About")).toBe(false);
  });

  it("a pointer that keeps moving across an item never opens it; it opens once the pointer settles", async () => {
    render(<SiteHeader />);
    const item = toggle("About").closest("li")!;
    fireEvent.pointerEnter(item, { pointerType: "mouse", clientX: 0, clientY: 30 });
    // Sweep: each intent check sees the pointer well past HOVER_INTENT_PX from the last one.
    for (let x = 0; x < 20; x++) {
      fireEvent.pointerMove(item, { pointerType: "mouse", clientX: x * (HOVER_INTENT_PX * 2), clientY: 30 });
      await wait(HOVER_INTENT_MS / 2);
      expect(isOpen("About")).toBe(false);
    }
    // Settle: no more movement, so the next check opens it.
    await waitFor(() => expect(isOpen("About")).toBe(true));
  });

  it("does not open when a touch pointer enters (touch taps the button instead)", async () => {
    render(<SiteHeader />);
    fireEvent.pointerEnter(toggle("About").closest("li")!, { pointerType: "touch" });
    await wait(HOVER_INTENT_MS * 2);
    expect(isOpen("About")).toBe(false);
  });

  it("pressing a page label to navigate does not also pop its menu open", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(within(main()).getByRole("link", { name: "Gallery" }));
    await wait(HOVER_INTENT_MS * 2);
    expect(isOpen("Gallery")).toBe(false);
  });

  it("Escape dismisses a hover-opened menu even when focus is elsewhere (WCAG 1.4.13)", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.hover(toggle("About"));
    await waitFor(() => expect(isOpen("About")).toBe(true));
    expect(document.activeElement).toBe(document.body);
    await user.keyboard("{Escape}");
    expect(isOpen("About")).toBe(false);
    expect(document.activeElement).toBe(document.body); // focus is not stolen
  });

  it("opening shows the list without a visibility transition, so it can take focus at once", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const panel = menu("About").parentElement!;
    expect(panel.className).toContain("invisible");
    expect(panel.className).toContain("transition-[opacity,transform,visibility]"); // closing: fade, then hide
    await user.click(toggle("About"));
    expect(panel.className).not.toContain("invisible");
    expect(panel.className).not.toContain("visibility"); // opening: visible immediately
    expect(panel.className).toContain("motion-reduce:transition-none");
  });

  it("a closed menu is inert at once, so a fast Tab can't land in it while it fades out", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    const panel = menu("About").parentElement!;
    expect(panel).toHaveAttribute("inert");
    await user.click(toggle("About"));
    expect(panel).not.toHaveAttribute("inert");
    await user.click(toggle("About"));
    // Browsers skip inert subtrees when tabbing; jsdom/user-event do not model inert,
    // so the attribute is the contract here (the real-browser Tab check is in the PR notes).
    expect(panel).toHaveAttribute("inert");
  });

  it("when the mouse closes a menu that holds keyboard focus, focus returns to its button, not <body>", async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);
    toggle("About").focus();
    await user.keyboard("{ArrowDown}");
    expect(within(menu("About")).getAllByRole("link")[0]).toHaveFocus();
    // Mouse rests on another item: it opens, About closes under the keyboard user.
    await user.hover(toggle("News & Events"));
    await waitFor(() => expect(isOpen("News & Events")).toBe(true));
    expect(isOpen("About")).toBe(false);
    expect(toggle("About")).toHaveFocus();
  });

  it("pressing the label of an open menu closes it, even for the page you are on", async () => {
    pathname.current = "/about";
    const user = userEvent.setup();
    render(<SiteHeader />);
    await user.click(toggle("About"));
    expect(isOpen("About")).toBe(true);
    await user.click(within(main()).getByRole("link", { name: "About" }));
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
