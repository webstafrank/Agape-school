import { describe, expect, it } from "vitest";
import { heroVideoReducer, initialHeroVideoState as initial, nextClip, resolveClip } from "./heroClips";

describe("nextClip", () => {
  it("moves to the following clip and wraps around", () => {
    expect(nextClip([1, 2, 3], 1)).toBe(2);
    expect(nextClip([1, 2, 3], 3)).toBe(1);
    expect(nextClip([7], 7)).toBe(7);
  });

  it("starts at the first clip when the current one is unknown, and is null for no clips", () => {
    expect(nextClip([1, 2], null)).toBe(1);
    expect(nextClip([1, 2], 99)).toBe(1);
    expect(nextClip([], 1)).toBeNull();
  });
});

describe("resolveClip", () => {
  it("keeps the current clip while it can play", () => {
    expect(resolveClip([1, 2, 3], [1, 2, 3], 2)).toBe(2);
  });

  it("moves on to the next playable clip in order when the current one failed", () => {
    expect(resolveClip([1, 2, 3], [1, 3], 2)).toBe(3);
    expect(resolveClip([1, 2, 3], [1, 2], 3)).toBe(1); // wraps
  });

  it("falls back to the first playable clip when the current one is no longer listed", () => {
    expect(resolveClip([4, 5], [4, 5], 3)).toBe(4);
    expect(resolveClip([1, 2], [1, 2], null)).toBe(1);
  });

  it("is null when nothing can play", () => {
    expect(resolveClip([1, 2], [], 1)).toBeNull();
    expect(resolveClip([], [], null)).toBeNull();
  });
});

describe("heroVideoReducer", () => {
  it("marks the front clip as ready and started when it plays", () => {
    const s = heroVideoReducer(initial, { type: "playing", slot: 0, id: 1 });
    expect(s).toMatchObject({ frontId: 1, readyId: 1, started: true, front: 0 });
  });

  it("ignores the back slot playing unless it is time to move on", () => {
    const s = heroVideoReducer(initial, { type: "playing", slot: 0, id: 1 });
    expect(heroVideoReducer(s, { type: "playing", slot: 1, id: 2 })).toBe(s);
  });

  it("swaps slots and starts a crossfade when the back slot plays after `next`", () => {
    let s = heroVideoReducer(initial, { type: "playing", slot: 0, id: 1 });
    s = heroVideoReducer(s, { type: "next" });
    expect(s.wantNext).toBe(true);
    s = heroVideoReducer(s, { type: "playing", slot: 1, id: 2 });
    expect(s).toMatchObject({ front: 1, frontId: 2, readyId: 2, oldId: 1, fading: true, wantNext: false });
    s = heroVideoReducer(s, { type: "settled" });
    expect(s).toMatchObject({ fading: false, oldId: null, front: 1, frontId: 2 });
  });

  it("records each failed clip once, and blocked / paused flags", () => {
    let s = heroVideoReducer(initial, { type: "failed", id: 3 });
    expect(heroVideoReducer(s, { type: "failed", id: 3 })).toBe(s);
    s = heroVideoReducer(s, { type: "blocked" });
    s = heroVideoReducer(s, { type: "togglePause" });
    expect(s).toMatchObject({ failed: [3], blocked: true, paused: true });
    expect(heroVideoReducer(s, { type: "togglePause" }).paused).toBe(false);
  });
});
