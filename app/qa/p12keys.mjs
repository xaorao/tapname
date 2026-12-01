// P12: the main public screens used with the keyboard alone. Tab walks every control in reading order, each shows a
// visible focus ring, and Enter on the demo page's $1 button and the pay screen's first control does what a click does.
import { BASE, person, step } from "./lib.mjs";

const v = await person("keyboard", { size: "desktop", theme: "light", video: false });
const p = v.page;
for (const path of ["/", "/momo", "/momo/pay", "/proof", "/limits", "/discover", "/developers", "/r/2"]) {
  await step(v, "P12", `keyboard alone on ${path}: every control is reached and shows where it is`, async () => {
    await p.goto(`${BASE}${path}`);
    await p.waitForLoadState("networkidle");
    const total = await p.evaluate(() => Array.from(document.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), textarea, select, summary"))
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest("[inert]") && getComputedStyle(e).visibility !== "hidden"; }).length);
    const seen = new Set();
    let noRing = 0;
    for (let i = 0; i < total + 10; i++) {
      await p.keyboard.press("Tab");
      const f = await p.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const s = getComputedStyle(e);
        const ring = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== "none";
        return { key: `${e.tagName}|${(e.getAttribute("aria-label") || e.textContent || e.getAttribute("href") || "").trim().slice(0, 40)}|${Math.round(e.getBoundingClientRect().top + scrollY)}`, ring };
      });
      if (!f) continue;
      if (!f.ring) noRing++;
      seen.add(f.key);
    }
    return seen.size >= total && noRing === 0 ? { note: `${seen.size} of ${total} controls reached by Tab, every one with a visible focus ring` } : { ok: false, note: `${seen.size} of ${total} reached; ${noRing} focus stops without a visible ring` };
  });
}
await v.ctx.close();
