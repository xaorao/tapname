import { readFileSync } from "node:fs";
import { BASE, EV, person } from "./lib.mjs";
const PW = readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").match(/QA_WALLET_EXTENSION_PASSWORD=(.*)/)[1].trim();
const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
const w = await person("p8wallet", { size: "desktop", theme: "light", video: false, extension: EXT });
const p = w.page;
let [sw] = w.ctx.serviceWorkers(); if (!sw) sw = await w.ctx.waitForEvent("serviceworker");
const id = new URL(sw.url()).host;
sw.on("console", (m) => console.log("SW", m.type(), m.text().slice(0, 200)));
await p.goto(`${BASE}/start`);
await p.waitForTimeout(2000);
const pending = p.evaluate(async () => { try { return await window.qie.request({ method: "eth_requestAccounts" }); } catch (e) { return `ERR ${e?.code} ${e?.message}`; } });
await p.waitForTimeout(3000);
const pop = await w.ctx.newPage();
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.waitForTimeout(4000);
if (await pop.locator("input[type=password]").count()) {
  await pop.locator("input[type=password]").fill(PW);
  await pop.getByRole("button", { name: "Unlock" }).click();
  await pop.waitForTimeout(4000);
}
for (const x of w.ctx.pages()) console.log("page", x.url());
await pop.screenshot({ path: `${EV}/screenshots/P8/probe-popup.png`, mask: [pop.locator("input")] });
console.log("POPUP URL", pop.url());
console.log((await pop.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 800));
console.log("RESULT", await Promise.race([pending, new Promise((r) => setTimeout(() => r("still pending"), 5000))]));
await w.ctx.close();
