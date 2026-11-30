import { chromium } from "@playwright/test";
const b = await chromium.launch(); const p = await b.newPage();
await p.goto("https://tapname.vercel.app/"); await p.waitForLoadState("networkidle");
for (const d of await p.locator("details").all()) await d.evaluate((el) => (el.open = true));
console.log((await p.locator("body").innerText()).replace(/\n{2,}/g, "\n"));
await b.close();
