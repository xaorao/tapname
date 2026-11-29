import { describe, expect, it } from "vitest";
import { claimsAMark } from "./pages";

/** A display name must not be able to dress itself as one of the trust marks. */
describe("names that imitate a trust mark", () => {
  it.each(["Anish ✓", "Anish ✔ Verified", "VERIFIED person", "anish · real name", "Real  Name Anish", "QIE Pass checked", "qiepass", "Official Anish", "Ｖｅｒｉｆｉｅｄ", "Anish ✅", "☑ Anish"])("refuses %s", (n) => {
    expect(claimsAMark(n)).toBe(true);
  });
  it.each(["Anish", "Mochi the cat", "Realtor Named Bob", "Vera Fied", "Pass the salt", "猫のもち", "Anish ♥ cats"])("allows %s", (n) => {
    expect(claimsAMark(n)).toBe(false);
  });
});
