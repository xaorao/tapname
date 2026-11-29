import { describe, expect, it } from "vitest";
import { earnedAt, lengthText } from "./streams";

const e18 = 10n ** 18n;

describe("what a stream has earned", () => {
  const total = 1000n * e18;
  it("is nothing at or before the start", () => {
    expect(earnedAt(total, 100, 200, 50)).toBe(0n);
    expect(earnedAt(total, 100, 200, 100)).toBe(0n);
  });
  it("is an even share of the time in between", () => {
    expect(earnedAt(total, 100, 200, 125)).toBe(250n * e18);
    expect(earnedAt(total, 100, 200, 150)).toBe(500n * e18);
  });
  it("is everything at and after the end", () => {
    expect(earnedAt(total, 100, 200, 200)).toBe(total);
    expect(earnedAt(total, 100, 200, 9999)).toBe(total);
  });
  it("never rounds up past what the contract would say", () => {
    // 10 wei over 3 seconds: the contract floors, so 3 then 6, never 4 or 7
    expect(earnedAt(10n, 0, 3, 1)).toBe(3n);
    expect(earnedAt(10n, 0, 3, 2)).toBe(6n);
    expect(earnedAt(10n, 0, 3, 2.9)).toBe(6n);
  });
});

describe("saying how long a stream is", () => {
  it("uses the largest unit that fits exactly", () => {
    expect(lengthText(60)).toBe("1 minute");
    expect(lengthText(90 * 60)).toBe("90 minutes");
    expect(lengthText(7200)).toBe("2 hours");
    expect(lengthText(86_400)).toBe("1 day");
    expect(lengthText(30 * 86_400)).toBe("30 days");
  });
});
