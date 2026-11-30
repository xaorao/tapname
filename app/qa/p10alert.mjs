// P10: a streamer's alert window is open; the QIE Wallet user pays the creator $0.50 in dollars; the alert pops up with
// who paid and how much, and the receipt is on the chain.
import { readFileSync } from "node:fs";
import { BASE, EV, person, qusdc, step } from "./lib.mjs";

const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const env = Object.fromEntries(readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const streamer = await person("p10stream", { size: "desktop", theme: "dark" });
await streamer.page.goto(`${BASE}/${handle}/alerts`);
await streamer.page.waitForLoadState("networkidle");

const w = await person("p8wallet", { size: "desktop", theme: "light", extension: "/Users/prateektripathi/hak/.qa/qiewallet-ext" });
const site = w.page;
const openWallet = async () => {
  let pop = w.ctx.pages().find((p) => p !== site && p.url().startsWith("chrome-extension://"));
  if (!pop) pop = await w.ctx.waitForEvent("page", { timeout: 6_000 }).catch(() => null);
  if (!pop) { const [sw] = w.ctx.serviceWorkers(); pop = await w.ctx.newPage(); await pop.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`); }
  await pop.waitForTimeout(3000);
  if (await pop.locator("input[type=password]").count()) { await pop.locator("input[type=password]").fill(env.QA_WALLET_EXTENSION_PASSWORD); await pop.getByRole("button", { name: "Unlock" }).click(); await pop.waitForTimeout(3000); }
  return pop;
};
await step(w, "P10", "the wallet user pays $0.50 in dollars while the creator's alert window is open", async () => {
  const c0 = await qusdc(creator);
  await site.goto(`${BASE}/${handle}/pay?amount=50`);
  await site.waitForLoadState("networkidle");
  await site.waitForTimeout(2000);
  const dollars = site.getByRole("radio", { name: /Dollars/ });
  if (await dollars.count()) await dollars.first().click();
  await site.getByRole("button", { name: /\$0\.50/ }).last().click();
  const windows = [];
  for (let i = 0; i < 3; i++) {
    const pop = await openWallet();
    const t = (await pop.locator("body").innerText()).replace(/\n+/g, " | ");
    await pop.screenshot({ path: `${EV}/screenshots/P10/alert-wallet-${i + 1}.png`, mask: [pop.locator("input")] });
    windows.push(t.slice(0, 120));
    const ok = (await pop.getByRole("button", { name: /^(Confirm|Sign|Approve)$/ }).allInnerTexts())[0];
    if (!ok) { await pop.close(); break; }
    await pop.getByRole("button", { name: ok, exact: true }).click();
    await pop.waitForTimeout(2500);
    if (await site.getByRole("heading", { name: "Paid! Yay!" }).isVisible().catch(() => false)) break;
  }
  await site.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 180_000 });
  const got = (await qusdc(creator)) - c0;
  return got > 0n ? { note: `creator +${Number(got) / 1e6} QUSDC | wallet windows: ${windows.join(" || ")}` } : { ok: false, note: `got ${got}` };
});
await step(streamer, "P10", "the alert pops up on the streamer's screen with who paid and how much", async () => {
  const pop = streamer.page.locator(".alert-pop");
  await pop.waitFor({ timeout: 60_000 });
  const t = (await pop.innerText()).replace(/\n+/g, " · ");
  await streamer.page.screenshot({ path: `${EV}/screenshots/P10/alert-popped.png` });
  return /\$0\.50|0\.50/.test(t) ? { note: t } : { ok: false, note: t };
});
await w.ctx.close();
await streamer.ctx.close();
