import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroVideo } from "@/lib/api";
import { FADE_MS, HERO_TINT_CLASS, HeroBackgroundVideo, MAX_CLIP_MS, STALL_MS } from "./HeroBackgroundVideo";

// --- Browser state the component reads, controllable per test ----------------

const env = {
  readyState: "complete" as DocumentReadyState,
  visibility: "visible" as DocumentVisibilityState,
  reduce: false,
  saveData: false,
};
const motionListeners = new Set<() => void>();
let observers: { callback: IntersectionObserverCallback }[] = [];
const play = vi.fn<(this: HTMLMediaElement) => Promise<void>>(() => Promise.resolve());
const pause = vi.fn<(this: HTMLMediaElement) => void>();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  Object.defineProperty(document, "readyState", { configurable: true, get: () => env.readyState });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => env.visibility });
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    value: {
      get saveData() {
        return env.saveData;
      },
      addEventListener() {},
      removeEventListener() {},
    },
  });
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes("reduce") && env.reduce;
    },
    addEventListener: (_: string, cb: () => void) => motionListeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => motionListeners.delete(cb),
  })) as unknown as typeof window.matchMedia;
  globalThis.IntersectionObserver = class {
    constructor(public callback: IntersectionObserverCallback) {
      observers.push(this);
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = pause;
});

afterEach(() => {
  vi.useRealTimers();
  Object.assign(env, { readyState: "complete", visibility: "visible", reduce: false, saveData: false });
  motionListeners.clear();
  observers = [];
  play.mockReset();
  play.mockImplementation(() => Promise.resolve());
  pause.mockReset();
});

const clipA: HeroVideo = { id: 1, url: "https://cdn.example/a.mp4", poster_url: "", alt_text: "Assembly" };
const clipB: HeroVideo = { id: 2, url: "https://cdn.example/b.mp4", poster_url: "https://cdn.example/b.jpg", alt_text: "Sports" };
const clipC: HeroVideo = { id: 3, url: "https://cdn.example/c.mp4", poster_url: "", alt_text: "Choir" };

const videos = () => document.querySelectorAll("video");
const front = () => document.querySelector<HTMLVideoElement>('video[data-slot="front"]');
const back = () => document.querySelector<HTMLVideoElement>('video[data-slot="back"]');
function must(el: HTMLVideoElement | null): HTMLVideoElement {
  if (!el) throw new Error("missing <video>");
  return el;
}
/** How often play() was called on this element. */
const playsOf = (el: HTMLVideoElement | null) => play.mock.contexts.filter((c) => c === el).length;
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** Waits for play() promise rejections to be handled. */
const flush = () => act(async () => {});

/** The front clip ends; the next one starts playing and crossfades in. */
function rotate() {
  fireEvent.ended(must(front()));
  fireEvent.playing(must(back()));
  tick(FADE_MS);
}

describe("HeroBackgroundVideo", () => {
  it("renders nothing, and asks for nothing, when there are no videos", () => {
    const { container } = render(<HeroBackgroundVideo videos={[]} />);
    expect(container).toBeEmptyDOMElement();
    expect(play).not.toHaveBeenCalled();
  });

  it("never names a video in the server HTML", () => {
    const html = renderToString(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(html).not.toContain("<video");
    expect(html).not.toContain(clipA.url);
    expect(html).not.toContain(clipB.url);
    // Without any poster there is nothing to show before load.
    expect(renderToString(<HeroBackgroundVideo videos={[clipA, clipC]} />)).toBe("");
  });

  it("server-renders the first poster still under the tint, so the hero is never bare navy", () => {
    const html = renderToString(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(html).toContain(clipB.poster_url);
    expect(html).toContain("bg-primary-950/75");
  });

  it("shows the poster still under the tint for reduced motion, with no video and no Pause button", () => {
    env.reduce = true;
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(videos()).toHaveLength(0);
    const still = screen.getByTestId("hero-still");
    expect(still).toHaveAttribute("aria-hidden", "true");
    expect(still.className).toContain("-z-20"); // same layer as the video, behind the glows
    const img = still.querySelector("img")!;
    expect(img).toHaveAttribute("src", clipB.poster_url); // exact URL: one fetch, reused by <video poster>
    expect(img).toHaveAttribute("alt", "");
    expect(still.lastElementChild!.className).toContain(HERO_TINT_CLASS);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the poster still when the browser asks to save data", () => {
    env.saveData = true;
    render(<HeroBackgroundVideo videos={[clipB]} />);
    expect(videos()).toHaveLength(0);
    expect(screen.getByTestId("hero-still").querySelector("img")).toHaveAttribute("src", clipB.poster_url);
  });

  it("swaps the still for the video once the page has loaded", () => {
    env.readyState = "interactive";
    render(<HeroBackgroundVideo videos={[clipB]} />);
    expect(screen.getByTestId("hero-still")).toBeInTheDocument();
    env.readyState = "complete";
    act(() => {
      window.dispatchEvent(new Event("load"));
    });
    expect(screen.queryByTestId("hero-still")).toBeNull();
    expect(must(front())).toHaveAttribute("poster", clipB.poster_url);
  });

  it("loads nothing before the window load event, then plays one clip muted, inline, without controls", () => {
    env.readyState = "interactive";
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(videos()).toHaveLength(0);
    expect(play).not.toHaveBeenCalled();

    env.readyState = "complete";
    act(() => {
      window.dispatchEvent(new Event("load"));
    });
    expect(videos()).toHaveLength(1); // the next clip waits until this one plays
    const el = must(front());
    expect(el).toHaveAttribute("src", clipA.url);
    expect(el).toHaveAttribute("preload", "auto");
    expect(el.muted).toBe(true);
    expect(el).toHaveAttribute("playsinline");
    expect(el).toHaveAttribute("disablepictureinpicture");
    expect(el).toHaveAttribute("disableremoteplayback");
    expect(el).not.toHaveAttribute("controls");
    expect(el.closest('[aria-hidden="true"]')).not.toBeNull(); // decorative
    expect(el.className).toContain("opacity-0"); // no poster: invisible until a frame plays
    expect(playsOf(el)).toBe(1);
  });

  it("puts the contrast tint over the video, behind the glows", () => {
    render(<HeroBackgroundVideo videos={[clipA]} />);
    const layer = must(front()).parentElement!;
    expect(layer.className).toContain("-z-20"); // the glows are -z-10
    const tint = layer.lastElementChild!;
    expect(tint.className).toContain(HERO_TINT_CLASS);
    // Under any text the tint is at least 75% primary-950 (AA on a white frame; see HERO_TINT_CLASS).
    expect(tint.className).toContain("bg-primary-950/75");
    expect(tint.className).toContain("lg:from-primary-950/85 lg:via-primary-950/75 lg:via-70%");
    expect(tint.className).toContain("z-20"); // above both video slots
  });

  it("skips the video for reduced motion, and stops it if reduced motion is turned on later", () => {
    env.reduce = true;
    const { unmount } = render(<HeroBackgroundVideo videos={[clipA]} />);
    expect(videos()).toHaveLength(0);
    unmount();

    env.reduce = false;
    render(<HeroBackgroundVideo videos={[clipA]} />);
    fireEvent.playing(must(front()));
    env.reduce = true;
    act(() => motionListeners.forEach((cb) => cb()));
    expect(videos()).toHaveLength(0);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("skips the video when the browser asks to save data", () => {
    env.saveData = true;
    const { container } = render(<HeroBackgroundVideo videos={[clipA]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("buffers the next clip only after the first one plays, with preload=metadata", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(back()).toBeNull();
    fireEvent.playing(must(front()));
    const next = must(back());
    expect(next).toHaveAttribute("src", clipB.url);
    expect(next).toHaveAttribute("preload", "metadata");
    expect(next).not.toHaveAttribute("poster");
    expect(next.className).toContain("opacity-0");
    expect(playsOf(next)).toBe(0); // not playing, only metadata
  });

  it("crossfades: after MAX_CLIP_MS the next clip fades in on top, with no gap of plain tint", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB, clipC]} />);
    const slotA = must(front());
    fireEvent.playing(slotA);
    const slotB = must(back());

    tick(MAX_CLIP_MS - 1);
    expect(playsOf(slotB)).toBe(0);
    tick(1);
    expect(playsOf(slotB)).toBe(1); // starts the next clip behind the current one
    expect(slotA.className).toContain("opacity-100"); // current clip stays until B really plays

    fireEvent.playing(slotB);
    expect(front()).toBe(slotB);
    expect(slotB.className).toContain("opacity-100"); // fades in...
    expect(slotB.className).toContain("z-10"); // ...on top
    expect(slotA.className).toContain("opacity-100"); // A stays fully visible underneath
    expect(slotB.className).toContain("transition-opacity");
    expect(slotB.className).toContain("motion-reduce:transition-none");

    tick(FADE_MS);
    expect(slotA.className).toContain("opacity-0"); // settled
    expect(pause.mock.contexts).toContain(slotA);
    expect(slotA).toHaveAttribute("src", clipC.url); // A's slot now buffers the clip after B
  });

  it("rotates through the clips in order on `ended` and wraps around", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB, clipC]} />);
    expect(front()).not.toHaveAttribute("loop");
    fireEvent.playing(must(front()));
    const order = [front()!.getAttribute("src")];
    for (let i = 0; i < 3; i++) {
      rotate();
      order.push(front()!.getAttribute("src"));
    }
    expect(order).toEqual([clipA.url, clipB.url, clipC.url, clipA.url]);
  });

  it("leaves an ended clip on its last frame under the crossfade (play() would rewind it)", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    const outgoing = must(front());
    fireEvent.playing(outgoing);
    Object.defineProperty(outgoing, "ended", { value: true, configurable: true });
    const before = playsOf(outgoing);
    fireEvent.ended(outgoing);
    expect(playsOf(outgoing)).toBe(before); // no rewind to frame 0
    expect(playsOf(back())).toBeGreaterThan(0); // the next clip starts instead
  });

  it("restarts a reused slot whose clip ended earlier, when its turn comes again (two clips)", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    const slotA = must(front());
    fireEvent.playing(slotA);
    Object.defineProperty(slotA, "ended", { value: true, configurable: true });
    fireEvent.ended(slotA);
    const slotB = must(back());
    fireEvent.playing(slotB);
    tick(FADE_MS); // B is in front now; A's slot waits behind, still "ended"
    expect(back()).toBe(slotA);
    const before = playsOf(slotA);
    Object.defineProperty(slotB, "ended", { value: true, configurable: true });
    fireEvent.ended(slotB);
    expect(playsOf(slotA)).toBeGreaterThan(before); // A plays again: no stall
  });

  it("skips a next clip that never starts (stall), and tries the one after it", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB, clipC]} />);
    const a = must(front());
    fireEvent.playing(a);
    Object.defineProperty(a, "ended", { value: true, configurable: true });
    fireEvent.ended(a);
    expect(back()).toHaveAttribute("src", clipB.url); // B asked to play, but never fires `playing`
    tick(STALL_MS - 1);
    expect(back()).toHaveAttribute("src", clipB.url);
    tick(1);
    expect(back()).toHaveAttribute("src", clipC.url); // B skipped
    expect(playsOf(back())).toBeGreaterThan(0);
    fireEvent.playing(must(back()));
    tick(FADE_MS);
    expect(front()).toHaveAttribute("src", clipC.url);
  });

  it("holds the stall clock while paused, and plays the last clip again when the only other one stalls", async () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    const a = must(front());
    fireEvent.playing(a);
    Object.defineProperty(a, "ended", { value: true, configurable: true });
    fireEvent.ended(a);
    fireEvent.click(screen.getByRole("button", { name: /pause/i }));
    tick(STALL_MS * 2);
    expect(back()).toHaveAttribute("src", clipB.url); // paused: B is not given up on
    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    const before = playsOf(a);
    tick(STALL_MS);
    expect(back()).toBeNull(); // B dropped; A is all that is left
    expect(front()).toHaveAttribute("loop");
    expect(playsOf(a)).toBeGreaterThan(before); // A plays again instead of freezing
  });

  it("loops a single clip instead of rotating", () => {
    render(<HeroBackgroundVideo videos={[clipA]} />);
    expect(front()).toHaveAttribute("loop");
    fireEvent.playing(must(front()));
    tick(MAX_CLIP_MS * 3);
    expect(videos()).toHaveLength(1);
    expect(front()).toHaveAttribute("src", clipA.url);
  });

  it("skips a clip that fails to load, in front or behind, and disappears when every clip fails", () => {
    const { container } = render(<HeroBackgroundVideo videos={[clipA, clipB, clipC]} />);
    fireEvent.error(must(front()));
    expect(front()).toHaveAttribute("src", clipB.url);

    fireEvent.playing(must(front()));
    expect(back()).toHaveAttribute("src", clipC.url);
    fireEvent.error(must(back()));
    expect(front()).toHaveAttribute("src", clipB.url); // B keeps playing
    expect(back()).toBeNull(); // A and C are out of the rotation
    expect(front()).toHaveAttribute("loop"); // one clip left
    fireEvent.error(must(front()));
    expect(videos()).toHaveLength(0);
    // No video left: the poster still (B is the clip with one) takes its place, never a bare panel.
    expect(container.querySelector("img")).toHaveAttribute("src", clipB.poster_url);
  });

  it("removes the video entirely when the browser blocks autoplay (NotAllowedError)", async () => {
    play.mockImplementationOnce(() => Promise.reject(new DOMException("blocked", "NotAllowedError")));
    const { container } = render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    await flush();
    expect(videos()).toHaveLength(0); // nothing left to keep downloading
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByTestId("hero-still").querySelector("img")).toHaveAttribute("src", clipB.poster_url);
  });

  it("ignores an interrupted play() (AbortError) and skips a clip whose play() fails otherwise", async () => {
    play.mockImplementationOnce(() => Promise.reject(new DOMException("interrupted", "AbortError")));
    const { unmount } = render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    await flush();
    expect(front()).toHaveAttribute("src", clipA.url);
    unmount();

    play.mockImplementationOnce(() => Promise.reject(new DOMException("bad codec", "NotSupportedError")));
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    await flush();
    expect(front()).toHaveAttribute("src", clipB.url);
  });

  it("shows the poster on the front slot before its first frame, and never on the hidden slot", () => {
    const { unmount } = render(<HeroBackgroundVideo videos={[clipB, clipA]} />);
    const el = must(front());
    expect(el).toHaveAttribute("poster", clipB.poster_url);
    expect(el.className).toContain("opacity-100"); // the poster is visible, not a wasted request
    fireEvent.playing(el);
    expect(el).not.toHaveAttribute("poster");
    unmount();

    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    fireEvent.playing(must(front()));
    expect(back()).toHaveAttribute("src", clipB.url);
    expect(back()).not.toHaveAttribute("poster");
  });

  it("shows a Pause/Play button only once a clip plays; Pause stops the video and the rotation timer", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    expect(screen.queryByRole("button")).toBeNull();
    const slotA = must(front());
    fireEvent.playing(slotA);

    const button = screen.getByRole("button", { name: "Pause video" });
    expect(button.className).toContain("min-h-11"); // 44px target
    fireEvent.click(button);
    expect(pause.mock.contexts).toContain(slotA);
    expect(button).toHaveAccessibleName("Play video");
    expect(slotA.className).toContain("opacity-100"); // the paused frame stays

    tick(MAX_CLIP_MS * 3);
    expect(playsOf(must(back()))).toBe(0); // no rotation while paused

    const before = playsOf(slotA);
    fireEvent.click(button);
    expect(button).toHaveAccessibleName("Pause video");
    expect(playsOf(slotA)).toBeGreaterThan(before);
    tick(MAX_CLIP_MS);
    expect(playsOf(must(back()))).toBe(1); // a fresh 10s after resuming
  });

  it("pauses video and rotation while the hero is off-screen or the tab is hidden, and resumes after", () => {
    render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    const slotA = must(front());
    fireEvent.playing(slotA);
    const see = (isIntersecting: boolean) =>
      act(() =>
        observers.forEach((o) =>
          o.callback([{ isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver),
        ),
      );
    const setTab = (visibility: DocumentVisibilityState) => {
      env.visibility = visibility;
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
    };

    tick(MAX_CLIP_MS / 2);
    see(false);
    expect(pause.mock.contexts).toContain(slotA);
    tick(MAX_CLIP_MS * 2);
    expect(playsOf(must(back()))).toBe(0);
    let before = playsOf(slotA);
    see(true);
    expect(playsOf(slotA)).toBeGreaterThan(before);

    tick(MAX_CLIP_MS / 2);
    setTab("hidden");
    expect(pause.mock.calls.length).toBeGreaterThanOrEqual(2);
    tick(MAX_CLIP_MS * 2);
    expect(playsOf(must(back()))).toBe(0);
    before = playsOf(slotA);
    setTab("visible");
    expect(playsOf(slotA)).toBeGreaterThan(before);
    tick(MAX_CLIP_MS);
    expect(playsOf(must(back()))).toBe(1);
  });

  it("leaves no timers behind after unmount, mid-clip or mid-crossfade", () => {
    const first = render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    fireEvent.playing(must(front()));
    expect(vi.getTimerCount()).toBe(1); // the rotation timer
    first.unmount();
    expect(vi.getTimerCount()).toBe(0);

    const second = render(<HeroBackgroundVideo videos={[clipA, clipB]} />);
    fireEvent.playing(must(front()));
    fireEvent.ended(must(front()));
    fireEvent.playing(must(back()));
    expect(vi.getTimerCount()).toBeGreaterThan(0); // the crossfade is settling
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps working when the videos list changes under it (never indexes past the end)", () => {
    const { rerender, container } = render(<HeroBackgroundVideo videos={[clipA, clipB, clipC]} />);
    fireEvent.playing(must(front()));
    rotate();
    rotate();
    expect(front()).toHaveAttribute("src", clipC.url);

    rerender(<HeroBackgroundVideo videos={[clipA]} />); // C was unflagged
    expect(front()).toHaveAttribute("src", clipA.url);
    expect(front()).toHaveAttribute("loop");
    expect(back()).toBeNull();
    fireEvent.playing(must(front()));

    rerender(<HeroBackgroundVideo videos={[clipB, clipA]} />);
    expect(front()).toHaveAttribute("src", clipA.url); // still listed: keeps playing

    rerender(<HeroBackgroundVideo videos={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
