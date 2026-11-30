import { expect, test } from "vitest";
import { ago } from "./ago";

test("ago says one and many properly", () => {
  expect(ago(10)).toBe("just now");
  expect(ago(60)).toBe("1 minute ago");
  expect(ago(150)).toBe("3 minutes ago");
  expect(ago(3600)).toBe("1 hour ago");
  expect(ago(5 * 3600)).toBe("5 hours ago");
  expect(ago(86400)).toBe("1 day ago");
  expect(ago(3 * 86400)).toBe("3 days ago");
});
