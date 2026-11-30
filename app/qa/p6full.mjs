import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person, step } from "./lib.mjs";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const club = `${BASE}/${handle}/club/pjpq74j0mk`;
const late = await person("p4fan1", { size: "desktop", theme: "light" });
await passkey(late);
await step(late, "P6", "the next person finds the seat full, even going straight to the pay address", async () => {
  await late.page.goto(club);
  await late.page.waitForLoadState("networkidle");
  await late.page.waitForTimeout(2000);
  const t = (await late.page.locator("main").innerText()).replace(/\n+/g, " · ");
  const join = await late.page.getByRole("link", { name: /Join as Friend/ }).count();
  const api = await late.page.evaluate(async () => (await fetch("/api/club?owner=0xAd169B5486E76c6E036868fDba0814103bAB952D&block=pjpq74j0mk")).text());
  await late.page.goto(`${BASE}/${handle}/pay?block=pjpq74j0mk&tier=7g89wtj0`);
  await late.page.waitForLoadState("networkidle");
  const back = /\/club\//.test(late.page.url());
  return /Full for now/.test(t) && join === 0 && back ? { note: `${t.match(/[^·]*[Ff]ull[^·]*/)?.[0]?.trim()}; the pay address sends them back to the club` } : { ok: false, note: `${t.slice(0, 220)} | join ${join} | api ${api} | url ${late.page.url()}` };
});
await late.ctx.close();
