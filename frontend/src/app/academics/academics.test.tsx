import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { academicSections } from "@/content/academics";
import { photos } from "@/content/photos";
import SectionPage, { dynamicParams, generateMetadata, generateStaticParams } from "./[section]/page";
import AcademicsPage from "./page";

const params = (section: string) => ({ params: Promise.resolve({ section }) });

// jsdom has no media playback: stub it so the banner clip can mount.
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const banner = () => document.querySelector<HTMLElement>("[data-page-header]")!;

describe("Academics overview", () => {
  it("links to all three section pages", () => {
    render(<AcademicsPage />);
    const list = screen.getByRole("heading", { name: "Our three sections" }).closest("section")!;
    for (const s of academicSections) {
      expect(within(list).getByRole("heading", { level: 3, name: s.name }).closest("a")).toHaveAttribute(
        "href",
        `/academics/${s.slug}`,
      );
    }
  });

  it("leads with a school photo, and each section row shows that section's photo", () => {
    render(<AcademicsPage />);
    expect(within(banner()).getByRole("img", { name: photos.graduates.alt })).toBeInTheDocument();
    const list = document.getElementById("sections")!;
    for (const s of academicSections) expect(within(list).getByRole("img", { name: s.photo.alt })).toBeInTheDocument();
  });

  it("marks Overview as current in the academics tabs", () => {
    render(<AcademicsPage />);
    const tabs = screen.getByRole("navigation", { name: "Academics sections" });
    expect(within(tabs).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });
});

describe("Academic section pages", () => {
  it("pre-renders exactly the three sections and 404s anything else", () => {
    expect(generateStaticParams()).toEqual([
      { section: "kindergarten" },
      { section: "primary" },
      { section: "junior-secondary" },
    ]);
    expect(dynamicParams).toBe(false);
  });

  it.each(academicSections.map((s) => [s.slug, s] as const))("renders %s from the content layer", async (slug, s) => {
    render(await SectionPage(params(slug)));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(s.name);
    const areas = screen.getByRole("region", { name: "Learning areas" });
    for (const area of s.learningAreas) {
      expect(within(areas).getByText(area)).toBeInTheDocument();
    }
    const tabs = screen.getByRole("navigation", { name: "Academics sections" });
    expect(within(tabs).getByRole("link", { name: s.name })).toHaveAttribute("aria-current", "page");
    // The closing band's button says what it does (round-3 review: "Admissions" was a label, not an action).
    // (Scoped to the band: the banner now has the same action.)
    const band = screen.getByRole("region", { name: `Interested in ${s.name}?` });
    expect(within(band).getByRole("link", { name: "Start your application" })).toHaveAttribute("href", "/admissions");
    expect(screen.getByRole("heading", { level: 2, name: `Learning in ${s.name}` })).toBeInTheDocument();
  });

  it.each(academicSections.map((s) => [s.slug, s] as const))("%s uses the shared layout", async (slug, s) => {
    render(await SectionPage(params(slug)));
    // Banner actions: apply, and a jump to the learning areas (which the target section carries).
    expect(within(banner()).getByRole("link", { name: "Start your application" })).toHaveAttribute("href", "/admissions");
    expect(within(banner()).getByRole("link", { name: "See learning areas" })).toHaveAttribute("href", "#areas");
    expect(document.getElementById("areas")).toBe(screen.getByRole("region", { name: "Learning areas" }));
    // At a glance: levels, ages and the number of learning areas, from the content layer.
    const glance = screen.getByRole("complementary", { name: "At a glance" });
    expect(within(glance).getByText(s.levels)).toBeInTheDocument();
    expect(within(glance).getByText(s.ages.replace(/^Ages\s+/, ""))).toBeInTheDocument();
    expect(within(glance).queryByText(/^Ages \d/)).toBeNull();
    expect(within(glance).getByText(String(s.learningAreas.length))).toBeInTheDocument();
    // A day at school: one timeline entry per moment, in order.
    const day = screen.getByRole("region", { name: "A day at school" });
    expect(within(day).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      ...s.dayMoments.map((m) => m.title),
      "Beyond the classroom",
    ]);
    // Journey: this stage is marked and not a link; the other two link to their pages.
    const journey = screen.getByRole("region", { name: "The Agape journey" });
    expect(within(journey).getByText("You are here").closest("[aria-current]")).toHaveTextContent(s.name);
    const others = academicSections.filter((o) => o.slug !== slug);
    expect(within(journey).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(others.map((o) => `/academics/${o.slug}`));
  });

  const clips = [
    ["kindergarten", "v1797493258/pp2vid.mp4"],
    ["primary", "v1797507919/primaryvid.mp4"],
    ["junior-secondary", "v1797507919/juniorvid.mp4"],
  ] as const;

  it.each(clips)("plays the %s clip behind the banner, muted, once the page has loaded", async (slug, file) => {
    render(await SectionPage(params(slug)));
    const clip = await waitFor(() => {
      const v = banner().querySelector("video");
      expect(v).not.toBeNull();
      return v!;
    });
    expect(clip).toHaveAttribute("src", `https://res.cloudinary.com/njy6wgkg/video/upload/${file}`);
    expect(clip.muted).toBe(true);
    // Decorative layer over the described photo, which stays in place if the clip never plays.
    expect(clip.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(clip).not.toHaveAttribute("poster"); // the photo is already there; don't fetch it twice
    // WCAG 2.2.2: once it plays, the moving banner can be paused.
    fireEvent.playing(clip);
    expect(await within(banner()).findByRole("button", { name: "Pause video" })).toBeInTheDocument();
  });

  it.each(clips)("names no %s video in the server HTML (it loads only after the page)", async (slug, file) => {
    const html = renderToString(await SectionPage(params(slug)));
    expect(html).not.toContain(".mp4");
    expect(html).not.toContain("<video");
    // The photo, though, is in the server HTML: it is what the visitor sees first.
    expect(html).toContain(file.split("/")[1].replace(".mp4", ".jpg"));
  });

  it("every section page has a clip with a poster from the same upload", () => {
    for (const s of academicSections) {
      expect(s.video, s.slug).toBeDefined();
      const version = s.video!.url.match(/\/(v\d+)\//)![1];
      expect(s.video!.poster_url).toContain(`so_1,q_auto,w_1280/${version}/`);
    }
  });

  it("calls notFound for an unknown section", async () => {
    await expect(SectionPage(params("senior-secondary"))).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  it("sets a per-section page title", async () => {
    await expect(generateMetadata(params("primary"))).resolves.toMatchObject({ title: "Primary — Academics" });
    await expect(generateMetadata(params("nope"))).resolves.toEqual({});
  });
});
