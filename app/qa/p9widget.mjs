// P9: the website button, copied as the share screen gives it, on two sites of a creator's own: an ordinary one and a
// strict one (a Content-Security-Policy that allows scripts only from itself and from our address). Each is served from
// this machine; the button must appear, look like ours, and open the pay page on our address in a new tab.
import { createServer } from "node:http";
import { BASE, EV, person, step } from "./lib.mjs";

const tag = `<script async src="${BASE}/widget.js" data-name="momo" data-label="Send Momo a treat"></script>`;
const floating = `<script async src="${BASE}/widget.js" data-name="momo" data-mode="floating"></script>`;
const page = (title, extra) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${extra}</head><body style="font-family:system-ui;padding:40px"><h1>${title}</h1><p>My little shop.</p>${tag}${floating}</body></html>`;
const strict = `default-src 'self'; script-src 'self' ${BASE}; style-src 'self'; img-src 'self'; connect-src 'self'`;
const server = createServer((req, res) => {
  if (req.url === "/strict") { res.writeHead(200, { "content-type": "text/html", "content-security-policy": strict }); res.end(page("A strict site", "")); return; }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(page("An ordinary site", ""));
}).listen(4701);

for (const [path, label] of [["/", "an ordinary site"], ["/strict", "a site with a strict security policy"]]) {
  const v = await person("p9visitor", { size: "desktop", theme: "light", video: false });
  v.allow.push(/Content Security Policy/);
  await step(v, "P9", `the button on ${label} appears, looks like ours, and opens the pay page on our address`, async () => {
    await v.page.goto(`http://localhost:4701${path}`);
    const btn = v.page.locator("a[data-tapname]").first();
    await btn.waitFor({ timeout: 30_000 });
    const n = await v.page.locator("a[data-tapname]").count();
    const look = await btn.evaluate((a) => getComputedStyle(a).backgroundColor);
    await v.page.screenshot({ path: `${EV}/screenshots/P9/widget-${path === "/" ? "ordinary" : "strict"}.png` });
    const [tab] = await Promise.all([v.ctx.waitForEvent("page"), btn.click()]);
    await tab.waitForLoadState("domcontentloaded");
    const url = tab.url();
    const heading = await tab.getByRole("button", { name: /Smile to pay|\$1/ }).first().isVisible().catch(() => false);
    return n === 2 && url.startsWith(`${BASE}/momo/pay`) && /255, 158, 187/.test(look) ? { note: `${n} buttons (inline and floating), pink as ours; opened ${url}; pay screen shown ${heading}` } : { ok: false, note: `${n} buttons, colour ${look}, opened ${url}` };
  });
  await v.ctx.close();
}
server.close();
