import { BASE, person } from "./lib.mjs";
const v = await person("keyboard", { size: "desktop", theme: "light", video: false });
const p = v.page;
await p.goto(`${BASE}/momo/pay`); await p.waitForLoadState("networkidle");
console.log("on screen:", (await p.evaluate(() => Array.from(document.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), textarea, select, summary")).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[inert]"); }).map((e) => `${e.tagName}:${e.getAttribute("type") ?? ""} ${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)} tabindex=${e.getAttribute("tabindex")}`))).join(" / "));
await v.ctx.close();
