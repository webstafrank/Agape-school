/**
 * Gate for the public site's spacing system (frozen UI rubric C2/C4): the round-3 review found
 * pages that bypassed the shared recipes in lib/styles.ts. This scans the public pages and the
 * components they use, so a hand-written gap or card padding fails here instead of in review.
 * (The live measurement is the audit script in the UI review notes; this is its cheap twin.)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "portal" ? [] : files(p); // portals have their own layout
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

const PUBLIC_PAGES = files(join(SRC, "app"));
const PUBLIC_COMPONENTS = [
  "AdmissionsCta", "GalleryPhoto", "GalleryVideo", "LifeAtAgape", "PostCard", "EventItem", "SectionsIntro",
  "PageHeader", "SiteFooter", "EnquiryForm", "ContactForm",
].map((n) => join(SRC, "components", `${n}.tsx`));
const SCANNED = [...PUBLIC_PAGES, ...PUBLIC_COMPONENTS];
const read = (p: string) => readFileSync(p, "utf8");
const rel = (p: string) => relative(SRC, p);

describe("public spacing system", () => {
  it("scans the public pages (sanity: the list is not empty)", () => {
    expect(PUBLIC_PAGES.map(rel)).toEqual(expect.arrayContaining(["app/about/page.tsx", "app/contact/page.tsx"]));
  });

  it("C2: content right under a SectionHeading uses headingGapClass, never a hand-written margin", () => {
    const offenders: string[] = [];
    for (const p of SCANNED) {
      const lines = read(p).split("\n");
      lines.forEach((line, i) => {
        if (!line.includes("<SectionHeading")) return;
        // The first element opened within the next few lines is the content under the heading.
        for (const next of lines.slice(i + 1, i + 5)) {
          if (next.includes("className={headingGapClass}")) break; // the shared gap, on its own
          const m = next.match(/className=(?:"([^"]*)"|\{`([^`]*)`\})/);
          if (!m) continue;
          const cls = m[1] ?? m[2];
          if (/(^|\s)mt-\d/.test(cls) && !cls.includes("headingGapClass")) offenders.push(`${rel(p)}:${i + 1}: ${cls.slice(0, 60)}`);
          break;
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("C4: media cards pad their caption/text with cardPaddingClass, like every other card", () => {
    // Round 4: the gallery video caption kept p-5 (20px) while other cards had the shared 24/28px.
    // (GalleryPhoto is not a card: its caption sits under a frameless photo.)
    for (const name of ["GalleryVideo", "PostCard"]) {
      const src = read(join(SRC, "components", `${name}.tsx`));
      expect(src, name).toContain("cardPaddingClass");
      expect(src, name).not.toMatch(/<(?:figcaption|div)[^>]*className="(?:[^"]*\s)?p-\d/);
    }
  });

  it("C4: public cards never override the shared card padding", () => {
    const offenders: string[] = [];
    for (const p of SCANNED) {
      read(p).split("\n").forEach((line, i) => {
        const m = line.match(/\$\{card(?:Link)?Class\}([^`]*)`/);
        if (m && /(^|\s)(?:sm:|md:|lg:)?p[xytrbl]?-\d/.test(m[1])) offenders.push(`${rel(p)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
