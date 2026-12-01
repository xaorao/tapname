import { BASE, person } from "./lib.mjs";
const v = await person("keyboard", { size: "desktop", theme: "light", video: false });
const p = v.page;
for (const path of ["/", "/momo/pay"]) {
  await p.goto(`${BASE}${path}`); await p.waitForLoadState("networkidle");
  const out = [];
  for (let i = 0; i < 45; i++) {
    await p.keyboard.press("Tab");
    out.push(await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return `${(s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none" ? "ring" : "NO RING"} ${e.tagName} ${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40)}`; }));
  }
  console.log(path, [...new Set(out.filter(Boolean))].filter((x) => x.startsWith("NO")).join(" / "));
  if (path.includes("pay")) console.log("all:", [...new Set(out.filter(Boolean))].map((x) => x.slice(5, 45)).join(" / "));
}
await v.ctx.close();
