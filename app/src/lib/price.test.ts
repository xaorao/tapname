import { describe, expect, it } from "vitest";
import { type Price, centsToWei, formatQie, roundingStep, weiToCents } from "./price";

const at = (usd: number): Price => ({ usdE8: BigInt(Math.round(usd * 1e8)), source: "feed", feedAge: 0 });
const e18 = 10n ** 18n;

describe("rounding a dollar amount to QIE", () => {
  it("at today's price, rounds to a hundredth of a QIE, as before", () => {
    const p = at(0.1584);
    expect(roundingStep(p)).toBe(10n ** 16n);
    expect(formatQie(centsToWei(300, p))).toBe("18.94");
  });
  it("never moves a payment's value by more than a tenth of a cent, at any price", () => {
    for (const usd of [0.001, 0.05, 0.1584, 1, 7.5, 50, 1000, 5000, 250_000]) {
      const p = at(usd);
      for (const cents of [50, 100, 300, 1234, 50_000]) {
        const back = Number((centsToWei(cents, p) * p.usdE8 * 1000n) / 10n ** 24n) / 1000; // in cents, unrounded
        expect(Math.abs(back - cents), `$${usd}/QIE, ${cents} cents`).toBeLessThanOrEqual(0.1);
      }
    }
  });
  it("still round-trips to the same cents", () => {
    for (const usd of [0.1584, 5000]) for (const cents of [50, 300, 1800]) expect(weiToCents(centsToWei(cents, at(usd)), at(usd))).toBe(cents);
  });
});

describe("writing a QIE amount", () => {
  it("uses two decimals from a hundredth of a QIE up", () => {
    expect(formatQie(18n * e18 + 94n * 10n ** 16n)).toBe("18.94");
    expect(formatQie(10n ** 16n)).toBe("0.01");
    expect(formatQie(1234n * e18)).toBe("1,234.00");
    expect(formatQie(0n)).toBe("0.00");
  });
  it("shows at least three figures for smaller amounts", () => {
    expect(formatQie(3n * 10n ** 15n)).toBe("0.003");
    expect(formatQie(593n * 10n ** 14n)).toBe("0.0593"); // a 1% fee on 5.93 QIE, as on a real mainnet receipt
    expect(formatQie(5n * 10n ** 17n)).toBe("0.50");
    expect(formatQie(6n * 10n ** 14n)).toBe("0.0006");
  });
  it("respects digits when they are given", () => {
    expect(formatQie(3n * 10n ** 15n, 2)).toBe("0.00");
    expect(formatQie(18n * e18, 4)).toBe("18.0000");
  });
});
