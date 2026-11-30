import { describe, expect, it } from "vitest";
import { linkBlock } from "./blocks";

const block = (url: string) => linkBlock.safeParse({ id: "abc12345", type: "link", title: "My shop", url });

describe("a link block's address", () => {
  it("may be empty while it is written, so the rest of the page still saves", () => {
    for (const u of ["", "https://", "http://", "  https://  "]) {
      const r = block(u);
      expect(r.success, u).toBe(true);
      expect(r.success && r.data.url).toBe("");
    }
  });
  it("keeps a real web address", () => {
    expect(block("https://shop.example/cats").success).toBe(true);
  });
  it("refuses anything else in plain words", () => {
    for (const u of ["shop.example", "javascript:alert(1)", "ftp://x.example", "not a link"]) {
      const r = block(u);
      expect(r.success, u).toBe(false);
      expect(!r.success && r.error.issues[0].message).toMatch(/does not look like a web address/);
    }
  });
});
