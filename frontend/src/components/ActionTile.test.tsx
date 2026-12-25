import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ActionTile } from "./ActionTile";

function renderTile(label: string, children?: React.ReactNode) {
  return render(
    <ul>
      <ActionTile href="/portal/staff/announcements" icon="megaphone" label={label} description="Send news to your classes." hint="2 posted by you">
        {children}
      </ActionTile>
    </ul>,
  );
}

describe("ActionTile", () => {
  it("links the label, and reads the description and live hint with it", () => {
    renderTile("Post an announcement");
    const link = screen.getByRole("link", { name: "Post an announcement" });
    expect(link).toHaveAttribute("href", "/portal/staff/announcements");
    const described = link.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["Send news to your classes.", "2 posted by you"]);
  });

  it("without a hint, shows no empty chip and describes the link by its description only", () => {
    render(
      <ul>
        <ActionTile href="/portal/bursar/reports" icon="results" label="Payments & expenses" description="Money in and out." />
      </ul>,
    );
    const link = screen.getByRole("link", { name: "Payments & expenses" });
    const ids = link.getAttribute("aria-describedby")!.split(" ");
    expect(ids).toHaveLength(1);
    expect(document.getElementById(ids[0])).toHaveTextContent("Money in and out.");
    expect(link.closest("li")!.querySelector(".rounded-lg")).toBeNull();
  });

  it("draws the hint as a tag that wraps cleanly, not a pill", () => {
    renderTile("Post an announcement");
    const chip = screen.getByText("2 posted by you");
    expect(chip.className).toContain("rounded-lg");
    expect(chip.className).not.toContain("rounded-full");
  });

  it("keeps the arrow on the same line as the last word, so it never wraps alone", () => {
    renderTile("Post an announcement");
    const link = screen.getByRole("link", { name: "Post an announcement" });
    const glued = link.querySelector(".whitespace-nowrap")!;
    expect(glued.textContent).toBe("announcement");
    expect(glued.querySelector("svg")).not.toBeNull();
    expect(link.firstChild?.textContent).toBe("Post an ");
  });

  it("handles a one-word label", () => {
    renderTile("Fees");
    const link = screen.getByRole("link", { name: "Fees" });
    expect(link.querySelector(".whitespace-nowrap")!.textContent).toBe("Fees");
  });

  it("keeps child shortcut links usable on their own", () => {
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- a stand-in; the tile only lays it out
    renderTile("Enter results", <a href="/portal/staff/results?class=3&subject=1">Maths</a>);
    expect(screen.getByRole("link", { name: "Maths" })).toHaveAttribute("href", "/portal/staff/results?class=3&subject=1");
  });
});
