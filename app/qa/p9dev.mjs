// P9 on the live site, as a developer and their customer would use it, following /developers word for word.
//   hook     the creator sets a webhook to the shop's server, sends a test, reads the signing secret
//   checkout the shop's customer (the QIE Wallet user) pays a checkout link with an order id and comes back to the
//            shop; the shop checks the order through the API and the kit; the signed webhook arrives and verifies
import { readFileSync, writeFileSync } from "node:fs";
import { Tapname } from "../../sdk/tapname.mjs";
import { BASE, EV, bal, passkey, person, qie, step, wallets } from "./lib.mjs";

const L = "P9";
const S = "/private/tmp/claude-501/-Users-prateektripathi-hak/051aea85-3627-4bf3-bd5b-29eee9fdb8e7/scratchpad";
const shop = readFileSync(`${S}/hookurl.txt`, "utf8").trim();
const hooks = () => readFileSync(`${S}/hooks.jsonl`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2];
const order = `QA-${Date.now().toString(36).toUpperCase()}`;

if (stage === "hook") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "the creator sets a webhook address and saves it", async () => {
    await c.page.goto(`${BASE}/app/developers`);
    await c.page.getByLabel("Address (https)").fill(`${shop}/hook`);
    await c.page.getByRole("button", { name: "Save", exact: true }).click();
    const t = await c.page.getByRole("status").filter({ hasText: /Saved/ }).first().innerText({ timeout: 30_000 });
    return { note: t };
  });
  await step(c, L, "the creator reads the signing secret and gives it to the shop's server", async () => {
    await c.page.getByRole("button", { name: "Show" }).click();
    const secret = (await c.page.getByTestId("secret").innerText()).trim();
    writeFileSync(`${S}/hook-secret.txt`, secret, { mode: 0o600 });
    return secret.length > 20 ? { note: `secret shown (${secret.length} characters), kept only on the shop's server` } : { ok: false, note: "no secret" };
  });
  await step(c, L, "a test is sent: the shop's server checks the signature and answers 200", async () => {
    const before = hooks().length;
    await c.page.getByRole("button", { name: "Send a test" }).click();
    const t = await c.page.getByRole("status").filter({ hasText: /Test sent|answered/ }).first().innerText({ timeout: 60_000 });
    const got = hooks().slice(before);
    return got.some((h) => h.ok) && /200/.test(t) ? { note: `${t} | server: ${JSON.stringify(got.at(-1))}` } : { ok: false, note: `${t} | ${JSON.stringify(got)}` };
  });
  await c.ctx.close();
}

if (stage === "checkout") {
  const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
  const w = await person("p8wallet", { size: "desktop", theme: "light", extension: EXT });
  const site = w.page;
  const env = Object.fromEntries(readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
  const url = `${BASE}/${handle}/checkout?amount=50&order=${order}&back=${encodeURIComponent(`${shop}/thanks`)}&label=${encodeURIComponent("QA stickers")}`;
  await step(w, L, "the shop's customer opens the checkout link, sees who is paid and what for, and pays with QIE Wallet", async () => {
    const c0 = await bal(creator);
    const before = hooks().length;
    await site.goto(url);
    await site.waitForLoadState("networkidle");
    await site.waitForTimeout(2000);
    const shown = (await site.locator("main").innerText()).replace(/\n+/g, " · ").slice(0, 200);
    await site.getByRole("button", { name: /\$0\.50/ }).last().click();
    let pop = w.ctx.pages().find((p) => p !== site && p.url().startsWith("chrome-extension://"));
    if (!pop) { const [sw] = w.ctx.serviceWorkers(); pop = await w.ctx.newPage(); await pop.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`); }
    await pop.waitForTimeout(3000);
    if (await pop.locator("input[type=password]").count()) { await pop.locator("input[type=password]").fill(env.QA_WALLET_EXTENSION_PASSWORD); await pop.getByRole("button", { name: "Unlock" }).click(); await pop.waitForTimeout(3000); }
    if (/Sign in to Tapname/.test(await pop.locator("body").innerText())) {
      await pop.screenshot({ path: `${EV}/screenshots/${L}/checkout-sign-in.png`, mask: [pop.locator("input")] });
      await pop.getByRole("button", { name: "Sign", exact: true }).click();
      await pop.waitForTimeout(4000);
      if (pop.isClosed() || !/approvals/.test(pop.url())) { const [sw] = w.ctx.serviceWorkers(); pop = await w.ctx.newPage(); await pop.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`); await pop.waitForTimeout(3000); }
    }
    await pop.screenshot({ path: `${EV}/screenshots/${L}/checkout-wallet-window.png`, mask: [pop.locator("input")] });
    const win = (await pop.locator("body").innerText()).replace(/\n+/g, " | ");
    await pop.getByRole("button", { name: "Confirm", exact: true }).click();
    await site.waitForURL((u) => u.toString().startsWith(shop), { timeout: 180_000 });
    const back = new URL(site.url());
    const got = (await bal(creator)) - c0;
    let hook = null;
    for (let i = 0; i < 60 && !hook; i++) { hook = hooks().slice(before).find((h) => h.ok && h.type === "payment.received"); if (!hook) await site.waitForTimeout(2000); }
    writeFileSync(`${S}/p9-last.json`, JSON.stringify({ order, receipt: back.searchParams.get("receipt") }));
    return got > 0n && back.searchParams.get("order") === order && hook
      ? { note: `page said: ${shown} | wallet: ${win.slice(0, 160)} | back at ${back.pathname}?receipt=${back.searchParams.get("receipt")}&order=${order} | creator +${qie(got)} | webhook verified: ${JSON.stringify(hook)}` }
      : { ok: false, note: `got ${got}; back ${site.url()}; hook ${JSON.stringify(hook)}` };
  });
  await w.ctx.close();
  const s = await person("p5stranger", { size: "desktop", theme: "light", video: false });
  await step(s, L, "the shop checks the order through the API and with the kit, as the guide says, before handing anything over", async () => {
    const api = await (await fetch(`${BASE}/api/v1/payments?payee=${handle}&order=${order}`)).json();
    const tap = new Tapname(BASE);
    const paid = await tap.isPaid({ payee: handle, order, cents: 50 });
    const unpaid = await tap.isPaid({ payee: handle, order: `${order}-NOPE`, cents: 50 });
    const r = api.receipts?.[0];
    return api.paid && paid && !unpaid && r?.payer?.toLowerCase() === wallets.qa.address.toLowerCase()
      ? { note: `paid ${api.paidUsdCents}¢, receipt ${r.id} from the wallet; kit isPaid true, and false for an order never paid` }
      : { ok: false, note: JSON.stringify(api).slice(0, 300) };
  });
  await s.ctx.close();
}
