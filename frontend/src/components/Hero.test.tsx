import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { edgeContainerClass } from "@/lib/styles";
import { Hero } from "./Hero";

describe("Hero", () => {
  it("lines its text up with the header's school name: the full-width row, not the centred content column", () => {
    render(<Hero />);
    const row = screen.getByRole("heading", { level: 1 }).closest("div.flex-1");
    expect(row).not.toBeNull();
    for (const cls of edgeContainerClass.split(" ")) expect(row!.classList).toContain(cls);
    expect(row!.className).not.toMatch(/max-w-/);
  });
});
