// P11: after the sponsor started holding places, a plain passkey payment on the live site still goes through.
import { readFileSync } from "node:fs";
import { BASE, EV, bal, passkey, person, qie, step } from "./lib.mjs";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const f = await person("p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, "P11", "a passkey tip of $0.50 still goes through the gas sponsor", async () => {
  const c0 = await bal(creator);
  await f.page.goto(`${BASE}/${handle}/pay?amount=50`);
  await f.page.waitForLoadState("networkidle");
  await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
  await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
  const got = (await bal(creator)) - c0;
  return got > 0n ? { note: `creator +${qie(got)} QIE` } : { ok: false, note: "not paid" };
});
await step(f, "P11", "joining the club's one seat, already taken, is refused before paying", async () => {
  const p4 = await person("p4fan1", { size: "desktop", theme: "light", video: false });
  await passkey(p4);
  await p4.page.goto(`${BASE}/${handle}/club/pjpq74j0mk`);
  await p4.page.waitForLoadState("networkidle");
  const t = (await p4.page.locator("main").innerText()).replace(/\n+/g, " · ");
  await p4.ctx.close();
  return /full/i.test(t) ? { note: t.match(/[^·]*full[^·]*/i)[0].trim() } : { ok: false, note: t.slice(0, 200) };
});
await f.ctx.close();
