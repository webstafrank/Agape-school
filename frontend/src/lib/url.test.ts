import { afterEach, describe, expect, it, vi } from "vitest";
import { replaceSearch } from "./url";

afterEach(() => vi.restoreAllMocks());

describe("replaceSearch", () => {
  it("replaces the current history entry with the new path and query (no push, no reload)", () => {
    window.history.replaceState(null, "", "/portal/bursar/expenses?method=cash");
    const length = window.history.length;
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    replaceSearch("/portal/bursar/expenses?method=cash&receipt=missing");
    expect(replace).toHaveBeenCalledWith(null, "", "/portal/bursar/expenses?method=cash&receipt=missing");
    expect(push).not.toHaveBeenCalled();
    expect(window.location.pathname + window.location.search).toBe("/portal/bursar/expenses?method=cash&receipt=missing");
    expect(window.history.length).toBe(length);
  });

  it("clears the query with the bare path", () => {
    window.history.replaceState(null, "", "/portal/bursar/payments?from=2026-11-01");
    replaceSearch("/portal/bursar/payments");
    expect(window.location.search).toBe("");
  });

  it.each(["https://evil.example/x", "//evil.example/x", "?method=cash", ""])("refuses %j (same-origin paths only)", (bad) => {
    expect(() => replaceSearch(bad)).toThrow(/same-origin path/);
  });
});
