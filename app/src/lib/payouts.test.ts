import { describe, expect, it } from "vitest";
import { parseLines } from "./payouts";

describe("reading a list of payouts", () => {
  it("reads a name and dollars, with a space, comma, tab or dollar sign", () => {
    expect(parseLines("mochi 5\nanish.qie, 12.50\nbob\t$3\n\n  0xE63A7e2C9B068056916d02807A976d42d460C92f 1.5  ")).toEqual([
      { line: "mochi 5", who: "mochi", cents: 500 },
      { line: "anish.qie, 12.50", who: "anish.qie", cents: 1250 },
      { line: "bob\t$3", who: "bob", cents: 300 },
      { line: "0xE63A7e2C9B068056916d02807A976d42d460C92f 1.5", who: "0xE63A7e2C9B068056916d02807A976d42d460C92f", cents: 150 },
    ]);
  });
  it("never guesses: a line it cannot read is marked, not skipped", () => {
    for (const bad of ["mochi", "5 mochi dollars", "mochi five", "mochi 5.123", "mochi -5", "mochi 5 6"]) expect(parseLines(bad)[0].problem, bad).toBeTruthy();
  });
  it("marks amounts outside what one payment allows", () => {
    expect(parseLines("mochi 0.49")[0].problem).toMatch(/\$0\.50 to \$500/);
    expect(parseLines("mochi 500.01")[0].problem).toMatch(/\$0\.50 to \$500/);
    expect(parseLines("mochi 500")[0].problem).toBeUndefined();
  });
});
