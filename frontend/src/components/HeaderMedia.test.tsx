import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { homeHero } from "@/content/home";
import { photos } from "@/content/photos";
import { HeaderMedia } from "./HeaderMedia";

describe("HeaderMedia", () => {
  it("frames the clip exactly like the photo it fades in over, so the picture doesn't jump", async () => {
    const { container } = render(<HeaderMedia photo={photos.graduates} video={homeHero.video} />);
    act(() => void window.dispatchEvent(new Event("load")));
    await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
    expect(photos.graduates.focus).toBeTruthy();
    expect(container.querySelector("img")!).toHaveClass(photos.graduates.focus!);
    expect(container.querySelector("video")!).toHaveClass(photos.graduates.focus!);
  });
});
