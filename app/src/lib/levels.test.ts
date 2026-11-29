import { describe, expect, it } from "vitest";
import { LEVELS, monthOf, standing, streak } from "./levels";

const day = (iso: string) => Math.floor(Date.parse(`${iso}T12:00:00Z`) / 1000);

describe("levels", () => {
  it("nobody has a level before giving a dollar", () => {
    expect(standing(0)).toMatchObject({ level: 0, toNext: 100, progress: 0 });
    expect(standing(97).level).toBe(0);
  });
  it("each level is reached at its amount, and a payment valued up to 2% short still counts", () => {
    for (const l of LEVELS) {
      expect(standing(l.from).level).toBe(l.level);
      expect(standing(Math.ceil(l.from * 0.98)).level).toBe(l.level);
      expect(standing(Math.ceil(l.from * 0.98) - 1).level).toBe(l.level - 1);
    }
  });
  it("says how far the next level is", () => {
    const s = standing(900);
    expect(s).toMatchObject({ level: 1, name: "Friend", toNext: 100 });
    expect(s.next?.name).toBe("Good friend");
    expect(s.progress).toBeCloseTo(0.9, 5);
  });
  it("the top level has nowhere further to go", () => {
    expect(standing(5_000_000)).toMatchObject({ level: 5, next: null, toNext: 0, progress: 1 });
  });
});

describe("monthly support streak", () => {
  const now = day("2026-11-27");
  it("no support, no streak", () => expect(streak([], now)).toEqual({ months: 0, alive: false, frozen: false }));
  it("supporting this month starts a streak of one", () => expect(streak([day("2026-11-03")], now)).toEqual({ months: 1, alive: true, frozen: false }));
  it("many payments in one month count once", () => expect(streak([day("2026-11-03"), day("2026-11-04"), day("2026-11-20")], now).months).toBe(1));
  it("months in a row add up", () => {
    expect(streak([day("2026-09-10"), day("2026-10-02"), day("2026-11-01")], now).months).toBe(3);
  });
  it("last month still counts while this month is not over", () => {
    expect(streak([day("2026-09-10"), day("2026-10-02")], now)).toEqual({ months: 2, alive: true, frozen: false });
  });
  it("two months without support ends it", () => {
    expect(streak([day("2026-08-10"), day("2026-09-02")], now)).toEqual({ months: 0, alive: false, frozen: false });
  });
  it("one missed month is forgiven once and not counted", () => {
    expect(streak([day("2026-08-10"), day("2026-09-02"), day("2026-11-05")], now)).toEqual({ months: 3, alive: true, frozen: true });
  });
  it("a second missed month ends the run there", () => {
    expect(streak([day("2026-05-10"), day("2026-07-02"), day("2026-09-02"), day("2026-11-05")], now)).toEqual({ months: 2, alive: true, frozen: true });
  });
  it("works across a new year", () => {
    expect(streak([day("2026-11-10"), day("2026-12-02"), day("2027-01-03")], day("2027-01-20")).months).toBe(3);
    expect(monthOf(day("2027-01-03")) - monthOf(day("2026-12-31"))).toBe(1);
  });
});
