// The last items that can be done from here, on the live site.
//   qr      the share screen's QR code is read the way a phone's camera reads it (the browser's own barcode reader)
//   wrong   the site opened at a different web address than tapname.vercel.app: a passkey sign-in is refused plainly
//   rpc     QIE's public nodes stop answering the browser: the money screen says so, nothing breaks
//   reader  what a screen reader is given on the main screens: every control has a name, headings are in order
import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person, step } from "./lib.mjs";

const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2];

if (stage === "qr") {
  const c = await person("creator1", { size: "desktop", theme: "light", video: false });
  await passkey(c);
  await step(c, "P0", "the QR code on the share screen, read like a phone camera reads it, opens the creator's page", async () => {
    await c.page.goto(`${BASE}/app/share`);
    const target = c.page.getByRole("img", { name: /QR code that opens/ });
    await target.waitFor({ timeout: 30_000 });
    const png = await target.screenshot({ path: `${EV}/screenshots/P0/share-qr.png` });
    const text = await c.page.evaluate(async (b64) => {
      if (!("BarcodeDetector" in window)) return "no barcode reader in this browser";
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const found = await new window.BarcodeDetector({ formats: ["qr_code"] }).detect(img);
      return found.map((f) => f.rawValue).join(" | ") || "nothing read";
    }, png.toString("base64"));
    let opened = "";
    if (/^https?:\/\//.test(text)) { const r = await fetch(text, { redirect: "follow" }); opened = `${r.status} ${r.url}`; }
    return /tapname\.vercel\.app\/qa2wve4db/.test(text) ? { note: `read "${text}"; opens ${opened}` } : { ok: false, note: `read "${text}"` };
  });
  await c.ctx.close();
}

if (stage === "wrong") {
  const tunnel = readFileSync("/tmp/tapname-tunnel.log", "utf8").match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  const f = await person("p5backer2", { size: "desktop", theme: "light", video: false });
  await passkey(f);
  f.allow.push(/status of 4\d\d/, /SecurityError|not a valid domain|relying party/i);
  await step(f, "P2", "signing in at a different web address than tapname.vercel.app is refused plainly, and nothing breaks", async () => {
    await f.page.goto(`${tunnel}/start`);
    await f.page.waitForLoadState("networkidle");
    const btn = f.page.getByRole("button", { name: /Sign in|passkey/i }).first();
    if (await btn.isVisible().catch(() => false)) await btn.click();
    await f.page.waitForTimeout(4000);
    const t = (await f.page.locator("main").innerText()).replace(/\n+/g, " · ");
    const me = await f.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account).catch(() => null);
    await f.page.screenshot({ path: `${EV}/screenshots/P2/wrong-address.png`, fullPage: true });
    return !me ? { note: `not signed in; the screen says: ${t.slice(0, 220)}` } : { ok: false, note: "signed in at the wrong address" };
  });
  await f.ctx.close();
}

if (stage === "rpc") {
  const f = await person("creator1", { size: "desktop", theme: "dark", video: false });
  await passkey(f);
  f.allow.push(/ERR_FAILED|net::|Failed to load resource|requestfailed/);
  await step(f, "P11", "QIE's public nodes stop answering the browser: the money screen stays up and says what it cannot read", async () => {
    await f.page.route(/rpc\d?mainnet\.qie\.digital/, (r) => r.abort("failed"));
    await f.page.goto(`${BASE}/app/money`);
    await f.page.waitForTimeout(8000);
    const t = (await f.page.locator("main").innerText()).replace(/\n+/g, " · ");
    await f.page.screenshot({ path: `${EV}/screenshots/P11/rpc-down-money.png`, fullPage: true });
    await f.page.goto(`${BASE}/${handle}/pay`);
    await f.page.waitForTimeout(6000);
    const pay = (await f.page.locator("main").innerText()).replace(/\n+/g, " · ");
    await f.page.screenshot({ path: `${EV}/screenshots/P11/rpc-down-pay.png`, fullPage: true });
    await f.page.unrouteAll({ behavior: "ignoreErrors" });
    const crash = /Application error|undefined|NaN/.test(t + pay);
    return !crash ? { note: `money: ${t.slice(0, 150)} || pay: ${pay.slice(0, 150)}` } : { ok: false, note: `${t.slice(0, 150)} || ${pay.slice(0, 150)}` };
  });
  await f.ctx.close();
}

if (stage === "reader") {
  const v = await person("visitor", { size: "phone", theme: "light", video: false });
  for (const path of ["/", `/${handle}`, `/${handle}/pay`, "/proof", "/limits", "/discover", "/r/2"]) {
    await step(v, "P12", `what a screen reader is given on ${path}`, async () => {
      await v.page.goto(`${BASE}${path}`);
      await v.page.waitForLoadState("networkidle");
      const tree = await v.page.locator("body").ariaSnapshot();
      const unnamed = (tree.match(/^\s*- (button|link)(\s*":?\s*"?)?$/gm) || []).length + (tree.match(/- (button|link) ""/g) || []).length;
      const heads = [...tree.matchAll(/heading "([^"]*)" \[level=(\d)\]/g)].map((m) => Number(m[2]));
      const jumps = heads.filter((h, i) => i > 0 && h - heads[i - 1] > 1).length;
      const h1 = heads.filter((h) => h === 1).length;
      const fs = await import("node:fs");
      fs.writeFileSync(`${EV}/notes/reader-${path.replace(/\W+/g, "_") || "home"}.txt`, tree);
      return unnamed === 0 && h1 === 1 && jumps === 0 ? { note: `${tree.split("\n").length} lines read out; one main heading; no heading skips; every button and link named` } : { ok: false, note: `unnamed ${unnamed}, h1 ${h1}, heading jumps ${jumps}` };
    });
  }
  await v.ctx.close();
}
