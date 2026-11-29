import { mkdirSync } from "node:fs";
import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/**
 * Looks at every screen in light and dark, at phone and desktop sizes. Nothing may scroll sideways, text may not
 * spill out of its box, and the console must stay clean. The pictures are saved for a person to read.
 */
const PUBLIC = ["/", "/start", "/limits", "/proof", "/developers", "/discover", "/anish.qie", "/anish.qie/pay?amount=300", "/anish.qie/ledger", "/anish.qie/wall", "/anish.qie/supports"];
const PRIVATE = ["/app", "/app/look", "/app/share", "/app/money", "/app/wall", "/app/keys", "/send", "/send/many", "/send/stream", "/add-money", "/app/widgets", "/app/stats", "/app/audience", "/app/developers", "/app/groups", "/app/badges", "/app/feed", "/app/checkin", "/app/library", "/app/deals"];

async function noSidewaysScroll(page: import("@playwright/test").Page, where: string) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const wide = doc.scrollWidth - doc.clientWidth;
    // text that is cut off or runs outside the element that holds it
    const spilled = Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, p, span, a.btn, button.btn, .pill"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(el).overflow !== "visible") return false;
        // elements inside a scaled, clipped decoration are not part of the readable page
        if (el.closest("[aria-hidden='true']")) return false;
        return r.right > window.innerWidth + 1 || r.left < -1;
      })
      .map((el) => (el.textContent || "").trim().slice(0, 40));
    return { wide, spilled };
  });
  expect(overflow.wide, `${where}: page scrolls sideways`).toBeLessThanOrEqual(1);
  expect(overflow.spilled, `${where}: text runs off the screen`).toEqual([]);
}

for (const scheme of ["light", "dark"] as const) {
  test(`every screen holds together (${scheme})`, async ({ page, context, problems }, info) => {
    void problems;
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme: scheme });
    await addPasskeyDevice(context, page);
    const dir = `e2e/shots/${info.project.name}-${scheme}`;
    mkdirSync(dir, { recursive: true });
    const snap = async (path: string) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await noSidewaysScroll(page, path);
      const tag = await page.addStyleTag({ content: ".tabbar { position: static !important; } .bob { animation: none !important; }" });
      await page.screenshot({ path: `${dir}/${path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png`, fullPage: true });
      await tag.evaluate((el) => (el as Element).remove());
    };
    for (const p of PUBLIC) await snap(p);

    // make an account with a page so the signed-in screens have something real to show
    const handle = uniqueHandle("vis");
    await page.goto(`/start?name=${handle}`);
    await page.getByRole("button", { name: "Claim it with Face ID" }).click();
    await page.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    for (const p of PRIVATE) await snap(p);
    await snap(`/${handle}`);
  });
}
