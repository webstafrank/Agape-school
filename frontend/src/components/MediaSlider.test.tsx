import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Slide } from "@/content/slides";
import { MediaSlider, SLIDE_INTERVAL_MS } from "./MediaSlider";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => motion.reduce };
});

afterEach(() => {
  motion.reduce = false;
});

const slides: Slide[] = [
  { kind: "placeholder", caption: "First", tone: "primary" },
  { kind: "placeholder", caption: "Second", tone: "accent" },
  { kind: "placeholder", caption: "Third", tone: "deep" },
];

const status = () => screen.getByTestId("slide-status");
const sleep = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

describe("MediaSlider", () => {
  it("shows the first slide as a labelled carousel", () => {
    render(<MediaSlider slides={slides} label="Life at Agape" />);
    expect(screen.getByRole("region", { name: "Life at Agape" })).toHaveAttribute("aria-roledescription", "carousel");
    expect(status()).toHaveTextContent("Slide 1 of 3: First");
    expect(screen.getByRole("group", { name: "1 of 3" })).toBeInTheDocument();
  });

  it("moves with next/previous buttons and wraps around", async () => {
    const user = userEvent.setup();
    render(<MediaSlider slides={slides} label="Life" />);
    await user.click(screen.getByRole("button", { name: "Next slide" }));
    expect(status()).toHaveTextContent("Slide 2 of 3: Second");
    await user.click(screen.getByRole("button", { name: "Previous slide" }));
    await user.click(screen.getByRole("button", { name: "Previous slide" }));
    expect(status()).toHaveTextContent("Slide 3 of 3: Third");
  });

  it("jumps to a slide from its dot and marks it current", async () => {
    const user = userEvent.setup();
    render(<MediaSlider slides={slides} label="Life" />);
    const dot = screen.getByRole("button", { name: "Go to slide 3: Third" });
    await user.click(dot);
    expect(status()).toHaveTextContent("Slide 3 of 3");
    expect(dot).toHaveAttribute("aria-current", "true");
  });

  it("supports arrow keys", () => {
    render(<MediaSlider slides={slides} label="Life" />);
    fireEvent.keyDown(screen.getByRole("region"), { key: "ArrowRight" });
    expect(status()).toHaveTextContent("Slide 2 of 3");
    fireEvent.keyDown(screen.getByRole("region"), { key: "ArrowLeft" });
    expect(status()).toHaveTextContent("Slide 1 of 3");
  });

  it("auto-advances, and stops when paused", async () => {
    const user = userEvent.setup();
    render(<MediaSlider slides={slides} label="Life" intervalMs={60} />);
    await waitFor(() => expect(status()).toHaveTextContent("Slide 2 of 3"));

    // Pausing via the button (move pointer away so hover doesn't mask the test).
    await user.click(screen.getByRole("button", { name: "Pause slideshow" }));
    fireEvent.mouseLeave(screen.getByRole("region"));
    fireEvent.blur(screen.getByRole("button", { name: "Play slideshow" }));
    const frozen = status().textContent;
    await sleep(250);
    expect(status().textContent).toBe(frozen);
    expect(status()).toHaveAttribute("aria-live", "polite");
  });

  it("moves to the next slide by itself every 5 seconds by default", () => {
    expect(SLIDE_INTERVAL_MS).toBe(5000);
    vi.useFakeTimers();
    try {
      render(<MediaSlider slides={slides} label="Life" />);
      act(() => vi.advanceTimersByTime(4999));
      expect(status()).toHaveTextContent("Slide 1 of 3");
      act(() => vi.advanceTimersByTime(1));
      expect(status()).toHaveTextContent("Slide 2 of 3");
      act(() => vi.advanceTimersByTime(5000));
      expect(status()).toHaveTextContent("Slide 3 of 3");
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses while hovered", async () => {
    render(<MediaSlider slides={slides} label="Life" intervalMs={60} />);
    fireEvent.mouseEnter(screen.getByRole("region"));
    await sleep(250);
    expect(status()).toHaveTextContent("Slide 1 of 3");
  });

  it("does not auto-advance under reduced motion until the user presses play", async () => {
    motion.reduce = true;
    const user = userEvent.setup();
    render(<MediaSlider slides={slides} label="Life" intervalMs={60} />);
    await sleep(250);
    expect(status()).toHaveTextContent("Slide 1 of 3");

    await user.click(screen.getByRole("button", { name: "Play slideshow" }));
    fireEvent.mouseLeave(screen.getByRole("region"));
    fireEvent.blur(screen.getByRole("button", { name: "Pause slideshow" }));
    await waitFor(() => expect(status()).not.toHaveTextContent("Slide 1 of 3"));
  });

  it("renders images lazily via next/image and videos muted without autoplay", async () => {
    const user = userEvent.setup();
    render(
      <MediaSlider
        label="Media"
        slides={[
          { kind: "image", src: "/photo.jpg", alt: "Pupils reading", caption: "Library", width: 1600, height: 900 },
          { kind: "video", src: "/clip.mp4", alt: "Sports day video", caption: "Sports day" },
        ]}
      />,
    );
    const img = screen.getByRole("img", { name: "Pupils reading" });
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("sizes");

    await user.click(screen.getByRole("button", { name: "Next slide" }));
    const video = await screen.findByLabelText("Sports day video");
    expect(video.tagName).toBe("VIDEO");
    expect((video as HTMLVideoElement).muted).toBe(true);
    expect(video).not.toHaveAttribute("autoplay");
    expect(video).toHaveAttribute("preload", "none");
  });

  it("hides controls for a single slide", () => {
    render(<MediaSlider slides={[slides[0]]} label="Life" />);
    expect(screen.queryByRole("button", { name: "Next slide" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /slideshow/ })).not.toBeInTheDocument();
  });

  it("shows every photo side by side, each announced once with its caption", () => {
    const photo = (n: number) => ({ kind: "image" as const, src: `/p${n}.jpg`, alt: `Photo ${n}`, caption: `Caption ${n}`, width: 1200, height: 900 });
    render(<MediaSlider slides={[photo(1), photo(2)]} label="Life" />);
    for (const n of [1, 2]) {
      const slide = screen.getByRole("group", { name: `${n} of 2` });
      expect(within(slide).getByRole("img", { name: `Photo ${n}` })).toBeInTheDocument();
      expect(within(slide).getByText(`Caption ${n}`)).toBeInTheDocument();
    }
  });

  it("follows the visitor's own swipe: the photo scrolled to becomes the current one", () => {
    render(<MediaSlider slides={slides} label="Life" />);
    const strip = screen.getByRole("group", { name: "Life" });
    [...strip.children].forEach((el, i) => Object.defineProperty(el, "offsetLeft", { value: 16 + i * 300 }));
    Object.defineProperties(strip, { clientWidth: { value: 375 }, scrollWidth: { value: 1200 } });
    fireEvent.touchMove(strip);
    strip.scrollLeft = 290;
    fireEvent.scroll(strip);
    expect(status()).toHaveTextContent("Slide 2 of 3");
    strip.scrollLeft = 825; // the end: the last photo can't reach the left edge, but it is the one in view
    fireEvent.scroll(strip);
    expect(status()).toHaveTextContent("Slide 3 of 3");
  });

  it("scrolls the strip to the chosen photo, without animation under reduced motion", async () => {
    motion.reduce = true;
    const user = userEvent.setup();
    render(<MediaSlider slides={slides} label="Life" />);
    const strip = screen.getByRole("group", { name: "Life" });
    [...strip.children].forEach((el, i) => Object.defineProperty(el, "offsetLeft", { value: 16 + i * 300 }));
    strip.scrollTo = vi.fn();
    await user.click(screen.getByRole("button", { name: "Go to slide 3: Third" }));
    expect(strip.scrollTo).toHaveBeenCalledWith({ left: 600, behavior: "auto" });
  });
});
