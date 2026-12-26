import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { actionError, describeError, rowMessages } from "./errors";

describe("describeError", () => {
  it.each([
    [new ApiError(401, {}), "session", false],
    [new ApiError(403, {}), "forbidden", false],
    [new ApiError(500, {}), "server", true],
    [new ApiError(503, {}), "server", true],
    [new ApiError(404, {}), "other", true],
    [new TypeError("fetch failed"), "offline", true],
    [new Error("weird"), "other", true],
  ] as const)("%s → %s", (err, kind, canRetry) => {
    expect(describeError(err)).toMatchObject({ kind, canRetry });
  });
});

describe("actionError", () => {
  it("prefers the server's own explanation for validation and permission errors", () => {
    expect(actionError(new ApiError(400, { username: ["That username is already taken."] }), "x")).toBe(
      "That username is already taken.",
    );
    expect(actionError(new ApiError(403, { detail: "Only administrators can post school-wide." }), "x")).toBe(
      "Only administrators can post school-wide.",
    );
  });

  it("explains session, offline, and server problems in plain words", () => {
    expect(actionError(new ApiError(401, { detail: "Token is invalid" }), "x")).toBe("Your session has ended.");
    expect(actionError(new TypeError("fetch failed"), "x")).toMatch(/couldn't reach the school server/);
    expect(actionError(new ApiError(500, { detail: "Something went wrong on our side." }), "x")).toBe(
      "Something went wrong on our side.",
    );
  });

  it("falls back when there is nothing better to say", () => {
    expect(actionError(new ApiError(400, null), "That didn't work.")).toBe("That didn't work.");
    expect(actionError(new Error("?"), "That didn't work.")).toBe("That didn't work.");
  });
});

describe("rowMessages", () => {
  const bad = { score: ["Too high."], student: ["Not in class."] };
  it.each([
    ["keyed by position", { "2": bad }],
    ["a list with {} for valid rows", [{}, {}, bad]],
    ["a list with null for valid rows", [null, null, bad]],
  ])("reads errors %s", (_, rows) => {
    expect(rowMessages(new ApiError(400, { cells: rows }), "cells")).toEqual({ 2: "Too high. Not in class." });
  });

  it.each([
    ["a message about the whole table", { cells: { non_field_errors: ["This list may not be empty."] } }],
    ["a plain list of messages", { cells: ["This list may not be empty."] }],
    ["another field", { term: ["Pick a term."] }],
    ["no body", null],
  ])("finds no rows in %s", (_, data) => {
    expect(rowMessages(new ApiError(400, data), "cells")).toEqual({});
  });

  it("ignores anything but a 400", () => {
    expect(rowMessages(new ApiError(403, { cells: { 0: bad } }), "cells")).toEqual({});
    expect(rowMessages(new TypeError("fetch failed"), "cells")).toEqual({});
  });
});
