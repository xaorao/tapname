import { chromium } from "@playwright/test";
const b = await chromium.launch(); const p = await b.newPage();
for (const path of process.argv.slice(2)) {
  await p.goto("https://tapname.vercel.app" + path); await p.waitForLoadState("networkidle");
  console.log(`\n===== ${path}\n` + (await p.locator("main").first().innerText()).replace(/\n{2,}/g, "\n"));
}
await b.close();
