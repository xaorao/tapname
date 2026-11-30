import { expect, test } from "vitest";
import { attachment } from "./disposition";

test("any file name can be sent as a download header", () => {
  for (const name of ["cats.txt", "ねこの絵 🐱.txt", "बिल्ली.pdf", "café menu.pdf", 'bad"name\r\n.txt', "../../etc/passwd", ""]) {
    const h = attachment(name);
    expect(() => new Response("x", { headers: { "Content-Disposition": h } })).not.toThrow();
    expect(h).not.toMatch(/[\r\n]/);
  }
  expect(attachment("ねこ.txt")).toContain("filename*=UTF-8''%E3%81%AD%E3%81%93.txt");
  expect(attachment("cats.txt")).toBe(`attachment; filename="cats.txt"; filename*=UTF-8''cats.txt`);
  expect(attachment("../../etc/passwd")).not.toContain("/");
});
