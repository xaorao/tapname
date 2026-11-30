// P2: someone opens the site inside Instagram's own browser, where passkeys often fail: they are told plainly.
import { chromium, devices } from "@playwright/test";
import { BASE, EV, proof } from "./lib.mjs";
const b = await chromium.launch({ headless: false });
const ctx = await b.newContext({ ...devices["Pixel 7"], userAgent: devices["Pixel 7"].userAgent + " Instagram 312.0.0.34.111 Android" });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${BASE}/start`);
await p.waitForLoadState("networkidle");
const t = (await p.locator("main").innerText()).replace(/\n+/g, " · ");
await p.screenshot({ path: `${EV}/screenshots/P2/in-app-browser.png`, fullPage: true });
const warned = /in-app|Instagram|open (it )?in (your )?(Chrome|Safari|browser)/i.test(t);
proof({ level: "P2", action: "opening the site inside Instagram's browser warns to open it in the phone's own browser", persona: "visitor", size: "phone", theme: "light", verdict: warned && !errors.length ? "PASS" : "FAIL", note: (t.match(/[^·]*(in-app|Instagram|browser)[^·]*/i)?.[0] ?? t.slice(0, 160)).trim() });
console.log(warned ? "PASS" : "FAIL", t.match(/[^·]*(in-app|Instagram|browser)[^·]*/i)?.[0] ?? t.slice(0, 200));
await b.close();
