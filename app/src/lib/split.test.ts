import { describe, expect, it } from "vitest";
import { type Expense, balances, simplify, splitByShares, splitEqually } from "./split";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("splitting equally", () => {
  it("parts always add up to the whole", () => {
    for (const cents of [0, 1, 99, 100, 1001, 49_999]) for (const n of [1, 2, 3, 7, 13]) expect(sum(splitEqually(cents, n))).toBe(cents);
  });
  it("nobody pays more than one cent above anyone else", () => {
    const parts = splitEqually(1000, 3);
    expect(parts).toEqual([334, 333, 333]);
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
  });
  it("refuses nonsense", () => {
    expect(() => splitEqually(100, 0)).toThrow();
    expect(() => splitEqually(-1, 2)).toThrow();
    expect(() => splitEqually(10.5, 2)).toThrow();
  });
});

describe("splitting by shares", () => {
  it("follows the proportions", () => {
    expect(splitByShares(3000, [2, 1])).toEqual([2000, 1000]);
    expect(splitByShares(900, [1, 1, 1])).toEqual([300, 300, 300]);
    expect(splitByShares(1000, [3, 0, 1])).toEqual([750, 0, 250]);
  });
  it("parts always add up to the whole, whatever the shares", () => {
    let seed = 11;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let round = 0; round < 300; round++) {
      const n = 1 + Math.floor(rand() * 8);
      const shares: number[] = Array.from({ length: n }, () => Math.floor(rand() * 9));
      if (!shares.some((s) => s > 0)) shares[0] = 1;
      const cents = Math.floor(rand() * 100_000);
      const parts = splitByShares(cents, shares);
      expect(sum(parts)).toBe(cents);
      parts.forEach((p, i) => {
        expect(p).toBeGreaterThanOrEqual(0);
        if (shares[i] === 0) expect(p).toBe(0);
      });
    }
  });
  it("gives the odd cent to the largest remainder, and to the first on a tie", () => {
    expect(splitByShares(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitByShares(100, [1, 2])).toEqual([33, 67]);
  });
  it("refuses nonsense", () => {
    expect(() => splitByShares(100, [])).toThrow();
    expect(() => splitByShares(100, [0, 0])).toThrow();
    expect(() => splitByShares(100, [1, -1])).toThrow();
    expect(() => splitByShares(100, [1.5, 1])).toThrow();
  });
});

describe("balances", () => {
  const members = ["ann", "bob", "cat"];
  const dinner: Expense = { payer: "ann", cents: 3000, shares: { ann: 1000, bob: 1000, cat: 1000 } };
  it("always add up to zero", () => {
    const net = balances(members, [dinner, { payer: "bob", cents: 901, shares: { ann: 451, cat: 450 } }], [{ from: "cat", to: "ann", cents: 500 }]);
    expect(sum(Object.values(net))).toBe(0);
  });
  it("the one who paid is owed what the others ate", () => {
    expect(balances(members, [dinner], [])).toEqual({ ann: 2000, bob: -1000, cat: -1000 });
  });
  it("settling moves a balance toward zero for both sides", () => {
    expect(balances(members, [dinner], [{ from: "bob", to: "ann", cents: 1000 }])).toEqual({ ann: 1000, bob: 0, cat: -1000 });
  });
  it("a member who is in no expense stays at zero", () => {
    expect(balances([...members, "dan"], [dinner], []).dan).toBe(0);
  });
});

describe("simplifying debts", () => {
  it("clears every balance exactly", () => {
    const net = { ann: 2000, bob: -1000, cat: -1000 };
    const t = simplify(net);
    expect(balances(Object.keys(net), [], t.map((x) => ({ ...x })))).toEqual({ ann: -2000, bob: 1000, cat: 1000 }); // the mirror of what was owed
    expect(t).toEqual([
      { from: "bob", to: "ann", cents: 1000 },
      { from: "cat", to: "ann", cents: 1000 },
    ]);
  });
  it("removes the middle person from a chain", () => {
    // ann owes bob 10, bob owes cat 10: one payment from ann to cat settles everything
    expect(simplify({ ann: -1000, bob: 0, cat: 1000 })).toEqual([{ from: "ann", to: "cat", cents: 1000 }]);
  });
  it("never needs more than n - 1 payments, and leaves nothing behind", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let round = 0; round < 200; round++) {
      const n = 2 + Math.floor(rand() * 7);
      const net: Record<string, number> = {};
      let total = 0;
      for (let i = 0; i < n - 1; i++) {
        net[`m${i}`] = Math.floor(rand() * 20_000) - 10_000;
        total += net[`m${i}`];
      }
      net[`m${n - 1}`] = -total;
      const t = simplify(net);
      expect(t.length).toBeLessThanOrEqual(n - 1);
      const after = { ...net };
      for (const x of t) {
        expect(x.cents).toBeGreaterThan(0);
        after[x.from] += x.cents;
        after[x.to] -= x.cents;
      }
      expect(Object.values(after).every((c) => c === 0)).toBe(true);
    }
  });
  it("nothing to do when everyone is even", () => {
    expect(simplify({ ann: 0, bob: 0 })).toEqual([]);
  });
});
