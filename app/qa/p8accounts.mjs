import { BASE, person } from "./lib.mjs";
const w = await person("p8wallet", { size: "desktop", theme: "light", video: false, extension: "/Users/prateektripathi/hak/.qa/qiewallet-ext" });
await w.page.goto(`${BASE}/`);
await w.page.waitForTimeout(2000);
console.log("eth_accounts:", JSON.stringify(await w.page.evaluate(async () => window.qie.request({ method: "eth_accounts" }))));
await w.ctx.close();
