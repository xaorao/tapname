import { describe, expect, it } from "vitest";
import { parseLinks } from "./importlinks";

describe("reading a pasted list of links", () => {
  it("reads a title and an address, with or without a separator", () => {
    expect(parseLinks("My shop https://example.com/shop\nInstagram - https://instagram.com/mochi\nBlog: https://blog.example.com").links).toEqual([
      { title: "My shop", url: "https://example.com/shop" },
      { title: "Instagram", url: "https://instagram.com/mochi" },
      { title: "Blog", url: "https://blog.example.com/" },
    ]);
  });
  it("uses the site's name when there are no words, and adds https when it is missing", () => {
    expect(parseLinks("https://www.youtube.com/@mochi\ntwitch.tv/mochi").links).toEqual([
      { title: "youtube.com", url: "https://www.youtube.com/@mochi" },
      { title: "twitch.tv", url: "https://twitch.tv/mochi" },
    ]);
  });
  it("skips lines that are not links, and says which", () => {
    const r = parseLinks("hello there\njavascript:alert(1)\nfile:///etc/passwd\nhttps://ok.example.com\nlocalhost");
    expect(r.links).toEqual([{ title: "ok.example.com", url: "https://ok.example.com/" }]);
    expect(r.skipped).toEqual(["hello there", "javascript:alert(1)", "file:///etc/passwd", "localhost"]);
  });
  it("drops repeats and stops at the limit", () => {
    const r = parseLinks(["https://a.example.com", "https://a.example.com", "https://b.example.com", "https://c.example.com"].join("\n"), 2);
    expect(r.links.map((l) => l.url)).toEqual(["https://a.example.com/", "https://b.example.com/"]);
    expect(r.skipped).toEqual(["https://c.example.com"]);
  });
  it("keeps titles within the length a block allows", () => {
    expect(parseLinks(`${"x".repeat(100)} https://example.com`).links[0].title).toHaveLength(60);
  });
});
