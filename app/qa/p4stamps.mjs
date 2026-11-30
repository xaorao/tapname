// P4: the stamp card fills from real payments. No new money: the fan's two $0.50 payments should count.
import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person, step } from "./lib.mjs";

const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P4", "the creator gives a stamp for every $0.50", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^Stamp card/ }).first().click();
  const per = c.page.getByLabel("Dollars for one stamp");
  await per.fill("0.50");
  await per.blur();
  await c.page.waitForTimeout(2500);
  return { note: await c.page.getByTestId("save-status").innerText() };
});
await c.ctx.close();
const f = await person("p4fan1", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, "P4", "the fan's card shows a stamp for each of their payments", async () => {
  await f.page.goto(`${BASE}/${handle}`);
  const card = f.page.getByTestId("stamp-card");
  await card.waitFor({ timeout: 30_000 });
  await f.page.waitForTimeout(3000);
  const t = (await card.innerText()).replace(/\n+/g, " · ");
  return /2 of 5/.test(t) ? { note: t.slice(0, 160) } : { ok: false, note: t.slice(0, 200) };
});
await step(f, "P4", "a fan who has paid before is told so on the pay screen", async () => {
  await f.page.goto(`${BASE}/${handle}/pay`);
  const t = await f.page.getByTestId("paid-before").innerText({ timeout: 30_000 }).catch(() => "");
  return /paid .* (twice|2 times|times) before|before/.test(t) ? { note: t } : { ok: false, note: `shown: "${t}"` };
});
await f.ctx.close();
