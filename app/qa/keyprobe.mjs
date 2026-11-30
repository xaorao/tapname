// P4 follow-up: what the server tells the brush-pack buyer about their access.
import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person } from "./lib.mjs";
const { wallet: owner, handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const block = process.argv[2];
const f = await person("p4fan3", { size: "desktop", theme: "light", video: false });
await passkey(f);
await f.page.goto(`${BASE}/${handle}/p/${block}`);
await f.page.waitForTimeout(3000);
const me = await f.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account?.wallet ?? null);
const prod = await f.page.evaluate(async ([o, b]) => (await fetch(`/api/products?owner=${o}&block=${b}`)).text(), [owner, block]);
console.log("signed in as", me);
console.log("products api:", prod.slice(0, 600));
console.log("screen:", (await f.page.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 400));
await f.ctx.close();
