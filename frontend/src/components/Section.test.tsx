import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { containerClass, narrowContainerClass, sectionYClass } from "@/lib/styles";
import { Section } from "./Section";
import { SectionHeading } from "./SectionHeading";

describe("Section", () => {
  it("is a region named by its heading, with the site's rhythm and container", () => {
    render(
      <Section labelledBy="h">
        <h2 id="h">Our values</h2>
      </Section>,
    );
    const region = screen.getByRole("region", { name: "Our values" });
    expect(region.className).toContain(sectionYClass);
    expect(region.className).toContain("bg-surface");
    expect(region.firstElementChild!.className).toBe(containerClass);
  });

  it("uses an aria-label when there is no visible heading", () => {
    render(<Section label="Introduction">text</Section>);
    expect(screen.getByRole("region", { name: "Introduction" })).toBeInTheDocument();
  });

  it("swaps, not stacks, the container for the narrow width (one max-width only)", () => {
    render(
      <Section label="Form" width="narrow">
        x
      </Section>,
    );
    const inner = screen.getByRole("region", { name: "Form" }).firstElementChild!;
    expect(inner.className).toBe(narrowContainerClass);
    expect(inner.className.match(/\bmax-w-/g)).toHaveLength(1);
  });

  it.each([
    ["muted", "bg-surface-muted"],
    ["dark", "bg-primary-900"],
    ["warm", "bg-accent-100"],
  ] as const)("paints the %s tone", (tone, bg) => {
    render(
      <Section label="Band" tone={tone}>
        x
      </Section>,
    );
    const region = screen.getByRole("region", { name: "Band" });
    expect(region).toHaveAttribute("data-tone", tone);
    expect(region.className).toContain(bg);
  });
});

describe("SectionHeading", () => {
  it("renders an h2 with the given id, eyebrow and lead", () => {
    render(<SectionHeading id="v" eyebrow="Who we are" title="Our values" lead="What guides us." />);
    const h2 = screen.getByRole("heading", { level: 2, name: "Our values" });
    expect(h2).toHaveAttribute("id", "v");
    expect(h2.className).toContain("text-3xl");
    expect(h2.className).toContain("sm:text-4xl");
    expect(screen.getByText("Who we are").className).toContain("text-accent-700");
    expect(screen.getByText("What guides us.")).toBeInTheDocument();
  });

  it("switches to light text on a dark band", () => {
    render(<SectionHeading title="A word of welcome" eyebrow="Head teacher" lead="Hello" tone="dark" />);
    expect(screen.getByRole("heading", { level: 2 }).className).toContain("text-ink-inverse");
    expect(screen.getByText("Head teacher").className).toContain("text-accent-300");
    expect(screen.getByText("Hello").className).toContain("text-primary-100");
  });

  it("shows an optional action beside the heading", () => {
    render(<SectionHeading title="Latest news" action={<button type="button">See all</button>} />);
    expect(screen.getByRole("button", { name: "See all" })).toBeInTheDocument();
  });
});
