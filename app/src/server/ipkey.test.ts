import { expect, test } from "vitest";
import { ipKey } from "./ipkey";

test("a connection address is kept only as a stable fingerprint", () => {
  const a = ipKey("203.0.113.7");
  expect(a).toMatch(/^h:[0-9a-f]{32}$/);
  expect(a).not.toContain("203.0.113.7");
  expect(ipKey("203.0.113.7")).toBe(a); // the same connection is still recognised
  expect(ipKey("203.0.113.8")).not.toBe(a);
  expect(ipKey(a)).toBe(a); // already a fingerprint: unchanged
  expect(ipKey("unvouched")).toBe("unvouched"); // the shared bucket stays shared
});
