import { describe, expect, it } from "vitest";
import type { Announcement, TimetableEntry } from "@/lib/api";
import { initials } from "@/lib/format";
import { hintFrom, lessonsOn, newThisWeek } from "./portalHints";

const lesson = (o: Partial<TimetableEntry>): TimetableEntry => ({
  id: 1, school_class: 1, class_name: "Grade 5 Demo", subject: 1, subject_name: "Maths", teacher: 7, teacher_name: "T",
  day: 3, day_label: "Wednesday", start_time: "08:00:00", end_time: "08:35:00", room: "", ...o,
});
const notice = (published_at: string): Announcement => ({
  id: 1, title: "N", body: "", school_class: null, class_name: null, author_name: null, is_mine: false,
  published_at, updated_at: published_at,
});

describe("home page hints", () => {
  it("says loading / couldn't load before describing the data", () => {
    const describe = (n: number) => `${n} things`;
    expect(hintFrom({ status: "loading" }, describe)).toBe("Checking…");
    expect(hintFrom({ status: "error", error: new Error("x") }, describe)).toBe("Couldn't load");
    expect(hintFrom({ status: "ready", data: 3 }, describe)).toBe("3 things");
  });

  it("picks one day's lessons in time order, optionally for one teacher", () => {
    const entries = [
      lesson({ id: 1, start_time: "11:00:00" }),
      lesson({ id: 2, start_time: "08:00:00", teacher: 99 }),
      lesson({ id: 3, day: 2 }),
    ];
    expect(lessonsOn(entries, 3).map((l) => l.id)).toEqual([2, 1]);
    expect(lessonsOn(entries, 3, 7).map((l) => l.id)).toEqual([1]);
    expect(lessonsOn(entries, 5)).toEqual([]);
  });

  it("counts announcements from the last 7 days", () => {
    const now = new Date("2026-11-25T06:00:00Z");
    const items = [notice("2026-11-25T05:00:00Z"), notice("2026-11-18T06:00:00Z"), notice("2026-11-18T05:59:00Z")];
    expect(newThisWeek(items, now)).toBe(2);
    expect(newThisWeek([], now)).toBe(0);
  });
});

describe("initials", () => {
  it("uses the first and last name, upper-cased", () => {
    expect(initials("Testa Example")).toBe("TE");
    expect(initials("  amani  wanjiru  otieno ")).toBe("AO");
    expect(initials("Madonna")).toBe("M");
    expect(initials("")).toBe("?");
  });
});
