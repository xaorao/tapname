import { describe, expect, it } from "vitest";
import { clientIp, FRONT_DOOR_IP, FRONT_DOOR_KEY } from "./http";

const req = (h: Record<string, string>) => new Request("https://tapname.vercel.app/api/try", { headers: h });
const SECRET = "s3cret-front-door-value-0123456789";

describe("the visitor's address", () => {
  it("is the front door's word when it carries the secret", () => {
    expect(clientIp(req({ [FRONT_DOOR_KEY]: SECRET, [FRONT_DOOR_IP]: "203.0.113.7", "x-forwarded-for": "9.9.9.9" }), SECRET)).toBe("203.0.113.7");
  });
  it("ignores every header a visitor can write", () => {
    const faked: Record<string, string>[] = [{ "x-forwarded-for": "9.9.9.9" }, { "x-real-ip": "9.9.9.9" }, { [FRONT_DOOR_IP]: "9.9.9.9" }, { "x-forwarded-for": "9.9.9.9, 1.1.1.1", [FRONT_DOOR_IP]: "8.8.8.8" }];
    for (const h of faked) {
      expect(clientIp(req(h), SECRET)).toBe("unvouched");
    }
  });
  it("refuses a wrong or near-miss secret", () => {
    for (const k of ["wrong", SECRET.slice(0, -1), SECRET + "x", ""]) {
      expect(clientIp(req({ [FRONT_DOOR_KEY]: k, [FRONT_DOOR_IP]: "9.9.9.9" }), SECRET)).toBe("unvouched");
    }
  });
  it("needs an address with the secret", () => {
    expect(clientIp(req({ [FRONT_DOOR_KEY]: SECRET }), SECRET)).toBe("unvouched");
  });
  it("without a front door, reads the local proxy headers as before", () => {
    expect(clientIp(req({ "x-forwarded-for": "10.0.0.2, 10.0.0.1" }), "")).toBe("10.0.0.2");
    expect(clientIp(req({}), "")).toBe("local");
  });
});

describe("the trial fund and an unvouched request", () => {
  it("never offers money to a request the front door did not vouch for", async () => {
    process.env.FLOAT_KEY = "0x" + "11".repeat(32);
    const { trialOffer } = await import("./float");
    const offer = await trialOffer("0x0000000000000000000000000000000000000001", "unvouched");
    expect(offer.available).toBe(false);
    expect(offer.reason).toMatch(/public address/);
    delete process.env.FLOAT_KEY;
  });
});
