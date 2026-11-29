import { describe, expect, it } from "vitest";
import { rewardFor } from "./blocks";

const e18 = 10n ** 18n;
// a $500 goal that was 3000 QIE when the campaign started: 6 QIE to the dollar
const goalWei = 3000n * e18;
const goalCents = 50_000;
const rewards = [{ amount: 500 }, { amount: 1500 }, { amount: 5000 }];
const qie = (n: number) => (BigInt(Math.round(n * 1000)) * e18) / 1000n;

describe("which reward a pledge earns", () => {
  it("none below the cheapest", () => {
    expect(rewardFor(qie(20), goalWei, goalCents, rewards)).toBe(-1);
  });
  it("the dearest one the pledge reaches", () => {
    expect(rewardFor(qie(30), goalWei, goalCents, rewards)).toBe(0); // $5
    expect(rewardFor(qie(89), goalWei, goalCents, rewards)).toBe(1); // within 2% of $15: the pay screen rounds
    expect(rewardFor(qie(90), goalWei, goalCents, rewards)).toBe(1); // $15
    expect(rewardFor(qie(299), goalWei, goalCents, rewards)).toBe(2); // within 2% of $50
    expect(rewardFor(qie(3000), goalWei, goalCents, rewards)).toBe(2);
  });
  it("a pledge more than 2% short of an amount does not earn it", () => {
    expect(rewardFor(qie(29.3), goalWei, goalCents, rewards)).toBe(-1);
    expect(rewardFor(qie(88), goalWei, goalCents, rewards)).toBe(0);
  });
  it("does not depend on the order the rewards are listed in", () => {
    expect(rewardFor(qie(90), goalWei, goalCents, [{ amount: 5000 }, { amount: 500 }, { amount: 1500 }])).toBe(2);
  });
  it("no rewards, no reward", () => {
    expect(rewardFor(qie(90), goalWei, goalCents, [])).toBe(-1);
  });
});
