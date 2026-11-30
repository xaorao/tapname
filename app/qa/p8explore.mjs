// P8: open the real QIE Wallet extension in its own profile and show each screen of its own pages, to learn the way in.
import { EV, person } from "./lib.mjs";
const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
const w = await person("p8wallet", { size: "desktop", theme: "light", video: false, extension: EXT });
await w.page.waitForTimeout(4000);
let [sw] = w.ctx.serviceWorkers();
if (!sw) sw = await w.ctx.waitForEvent("serviceworker", { timeout: 20_000 });
const id = new URL(sw.url()).host;
console.log("extension id", id);
for (const p of w.ctx.pages()) console.log("open page", p.url());
const shot = async (p, n) => { await p.screenshot({ path: `${EV}/screenshots/P8/explore-${n}.png` }); console.log("shot", n, p.url()); console.log((await p.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 600)); };
const tab = w.ctx.pages().find((p) => p.url().startsWith("chrome-extension://")) ?? w.page;
if (!tab.url().startsWith("chrome-extension://")) await tab.goto(`chrome-extension://${id}/popup.html`).catch((e) => console.log("popup.html", e.message));
await tab.waitForTimeout(3000);
await shot(tab, "01");
console.log("buttons:", (await tab.getByRole("button").allInnerTexts()).join(" / "));
await w.ctx.close();
