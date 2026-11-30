import { describe, expect, it } from "vitest";
import { pageUpdate } from "./blocks";
import { plainIssue } from "./issues";

const page = (blocks: unknown[], extra: Record<string, unknown> = {}) => ({ displayName: "Momo", bio: "", theme: "ichigo", showEarnings: false, blocks, ...extra });
const first = (v: unknown) => {
  const r = pageUpdate.safeParse(v);
  if (r.success) throw new Error("expected a problem");
  return plainIssue(r.error.issues[0], (v as { blocks: { title: string }[] }).blocks);
};

describe("validation problems in plain words", () => {
  it("names the block and says a title is needed", () => {
    expect(first(page([{ id: "abc12345", type: "text", title: "", body: "", hidden: false }]))).toBe("“text”: The title is needed.");
  });
  it("speaks of money in dollars", () => {
    const t = first(page([{ id: "abc12345", type: "product", title: "Stickers", body: "", price: 10, gives: "file", flexible: false, detail: "", limit: 0, endsAt: "", bump: "", hidden: false }]));
    expect(t).toBe("“Stickers”: The price must be at least $0.50.");
  });
  it("says how long text may be", () => {
    expect(first(page([], { bio: "x".repeat(200) }))).toBe("The line about you can be up to 160 characters.");
  });
  it("keeps messages that were written for people", () => {
    expect(first(page([{ id: "abc12345", type: "link", title: "Shop", url: "nope", hidden: false }]))).toMatch(/^“Shop”: That does not look like a web address/);
  });
  it("never shows the library's own wording", () => {
    const t = first(page([{ id: "abc12345", type: "goal", title: "Tablet", body: "", target: 5, amounts: [300], hidden: false }]));
    expect(t).not.toMatch(/Too small|expected|>=/);
  });
});
