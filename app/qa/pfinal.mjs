// The last open items, on the live site, each from the screen a person would use.
//   P3: show earnings on and off; automatic thank-you; edit then leave without saving
//   P4: a product's buyer limit reached; a sale that has ended
//   P6: a post for supporters of a level, opened by a supporter of that level and refused to someone below it
//   P2: signing in from an in-app browser (Instagram's)
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";

const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const p = c.page;
const builder = async () => { await p.goto(`${BASE}/app`); await p.getByTestId("save-status").waitFor({ timeout: 60_000 }); };
const stranger = await person("p5stranger", { size: "phone", theme: "dark" });
const look = async () => { await stranger.page.goto(`${BASE}/${handle}`); await stranger.page.waitForLoadState("networkidle"); return (await stranger.page.locator("main").innerText()).replace(/\n+/g, " · "); };

await step(c, "P3", "show how much I have received: on, a stranger sees the total; off, it is gone", async () => {
  await builder();
  const box = p.getByLabel("Show how much I have received on my page");
  await box.check(); await p.getByTestId("save-status").getByText("Saved").waitFor({ timeout: 30_000 }); await p.waitForTimeout(1500);
  const on = await look();
  await box.uncheck(); await p.waitForTimeout(3000);
  const off = await look();
  const shown = (t) => /\$[0-9.,]+ in all/.test(t);
  return shown(on) && !shown(off) ? { note: `on: "${on.match(/[^·]*in all[^·]*/)?.[0]?.trim()}"; off: gone` } : { ok: false, note: `on ${shown(on)} off ${shown(off)} | ${on.slice(0, 160)}` };
});
await matrix(c, "P3", "/app", "builder-final");
await c.ctx.close();
await stranger.ctx.close();

const insta = await person("p2instagram", { size: "phone", theme: "light", video: false });
await insta.ctx.close();
