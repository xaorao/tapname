import { describe, expect, it } from "vitest";
import { lessonState, waitText } from "./courses";

const DAY = 86_400;
const bought = 1_800_000_000;

describe("when a lesson opens", () => {
  it("a free lesson is open to everyone, bought or not", () => {
    expect(lessonState({ free: true, afterDays: 0 }, null, bought)).toEqual({ open: true, why: "preview" });
    expect(lessonState({ free: true, afterDays: 30 }, null, bought)).toEqual({ open: true, why: "preview" });
  });
  it("a paid lesson is closed to someone who has not bought, whatever the day", () => {
    expect(lessonState({ free: false, afterDays: 0 }, null, bought + 999 * DAY)).toEqual({ open: false, why: "not-bought" });
  });
  it("a lesson for day 0 opens the moment the course is bought", () => {
    expect(lessonState({ free: false, afterDays: 0 }, bought, bought)).toEqual({ open: true, why: "bought" });
  });
  it("a later lesson opens exactly that many days after buying, not a second before", () => {
    const rule = { free: false, afterDays: 7 };
    expect(lessonState(rule, bought, bought + 7 * DAY - 1)).toEqual({ open: false, why: "not-yet", opensAt: bought + 7 * DAY });
    expect(lessonState(rule, bought, bought + 7 * DAY)).toEqual({ open: true, why: "bought" });
  });
  it("the days count from each buyer's own purchase", () => {
    const rule = { free: false, afterDays: 3 };
    const now = bought + 3 * DAY;
    expect(lessonState(rule, bought, now).open).toBe(true);
    expect(lessonState(rule, bought + DAY, now).open).toBe(false);
  });
  it("the owner reads everything", () => {
    expect(lessonState({ free: false, afterDays: 90 }, null, bought, true)).toEqual({ open: true, why: "owner" });
  });
});

describe("saying how long to wait", () => {
  it("uses days, then hours, then the hour", () => {
    expect(waitText(bought + 7 * DAY, bought)).toBe("in 7 days");
    expect(waitText(bought + 6 * DAY + 1, bought)).toBe("in 7 days");
    expect(waitText(bought + DAY + 1, bought)).toBe("in 2 days");
    expect(waitText(bought + 5 * 3600, bought)).toBe("in 5 hours");
    expect(waitText(bought + 60, bought)).toBe("within the hour");
    expect(waitText(bought - 60, bought)).toBe("within the hour");
  });
});
