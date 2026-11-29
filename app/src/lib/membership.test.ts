import { describe, expect, it } from "vitest";
import { MONTH, daysLeft, paidUntil } from "./membership";

const T = 1_800_000_000;

describe("membership length from payments", () => {
  it("nobody is a member without paying", () => expect(paidUntil([], 500)).toBe(0));
  it("one month's price buys thirty days", () => expect(paidUntil([{ time: T, cents: 500 }], 500)).toBe(T + MONTH));
  it("a payment a little under the price still counts, for price drift", () => expect(paidUntil([{ time: T, cents: 480 }], 500)).toBe(T + MONTH));
  it("a payment well under the price buys nothing", () => {
    expect(paidUntil([{ time: T, cents: 300 }], 500)).toBe(0);
    expect(paidUntil([{ time: T, cents: 1 }], 500)).toBe(0);
  });
  it("many small payments do not add up to a month", () => {
    expect(paidUntil(Array.from({ length: 50 }, (_, i) => ({ time: T + i, cents: 100 })), 500)).toBe(0);
  });
  it("paying for three months at once buys ninety days", () => expect(paidUntil([{ time: T, cents: 1500 }], 500)).toBe(T + 3 * MONTH));
  it("renewing early adds to the end, so no days are lost", () => {
    expect(paidUntil([{ time: T, cents: 500 }, { time: T + 10 * 86400, cents: 500 }], 500)).toBe(T + 2 * MONTH);
  });
  it("renewing after a lapse starts from the day of renewal", () => {
    const later = T + 3 * MONTH;
    expect(paidUntil([{ time: T, cents: 500 }, { time: later, cents: 500 }], 500)).toBe(later + MONTH);
  });
  it("order of the records does not matter", () => {
    const a = [{ time: T + 10 * 86400, cents: 500 }, { time: T, cents: 500 }];
    expect(paidUntil(a, 500)).toBe(T + 2 * MONTH);
  });
  it("days left counts up to the last day and never goes below zero", () => {
    expect(daysLeft(T + MONTH, T)).toBe(30);
    expect(daysLeft(T + MONTH, T + MONTH - 1)).toBe(1);
    expect(daysLeft(T + MONTH, T + MONTH + 5)).toBe(0);
  });
});
