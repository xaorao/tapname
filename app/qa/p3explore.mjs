// P3, first pass: open the block menu and every block's editor on the live page, photograph it and list its fields.
import { writeFileSync } from "node:fs";
import { BASE, EV, passkey, person, snap, step } from "./lib.mjs";

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const p = c.page;
const found = {};
await step(c, "P3", "open the builder and the block menu", async () => {
  await p.goto(`${BASE}/app`);
  await p.getByRole("button", { name: "Add a block" }).click();
  await p.waitForTimeout(800);
  found.menu = ["Treat jar", "Link", "Note", "Goal", "Product", "Club", "Post", "Booking", "Ask me", "Event", "Stamp card", "Campaign", "Course", "Board", "Commission"];
  const items = [];
  for (const k of found.menu) if (await p.getByRole("button", { name: new RegExp(`^${k}`) }).first().isVisible().catch(() => false)) items.push(k);
  return { note: `${items.length} choices: ${found.menu.join(" | ").slice(0, 400)}` };
});
writeFileSync(`${EV}/notes/p3-menu.json`, JSON.stringify(found, null, 1));
for (const item of found.menu ?? []) {
  const label = item.split(" · ")[0].trim();
  if (!label || /close/i.test(label)) continue;
  await step(c, "P3", `editor: ${label}`, async () => {
    await p.goto(`${BASE}/app`);
    await p.getByRole("button", { name: "Add a block" }).click();
    await p.getByRole("button", { name: new RegExp(`^${label}`) }).first().click();
    await p.waitForTimeout(1500);
    const fields = await p.evaluate(() =>
      Array.from(document.querySelectorAll("input, textarea, select, [role=radio], [role=checkbox], button"))
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => {
          const id = el.getAttribute("id");
          const lab = (id && document.querySelector(`label[for="${id}"]`)?.textContent) || el.closest("label")?.textContent || el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.textContent;
          return `${el.tagName.toLowerCase()}${el.getAttribute("type") ? ":" + el.getAttribute("type") : ""}=${(lab || "").trim().replace(/\s+/g, " ").slice(0, 60)}`;
        }),
    );
    found[label] = fields;
    writeFileSync(`${EV}/notes/p3-menu.json`, JSON.stringify(found, null, 1));
    return { note: `${fields.length} controls` };
  }, { label: `editor-${label}` });
}
await snap(c, "P3", "builder-after-explore");
await c.ctx.close();
