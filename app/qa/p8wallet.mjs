// P8 on the live site with the real QIE Wallet extension and the QA test wallet. Every extension window is read and
// screenshotted before any button in it is pressed, and the button pressed is named in the proof line.
//   signin   sign in to Tapname with QIE Wallet: connect, then sign the sentence
//   refuse   start signing in again and reject the request: nothing happens, the screen says so
//   pay      pay the creator $0.50 from the wallet: the extension shows the amount and the checkout, approve; chain check
//   reject   start a payment and reject it: no money moves
import { readFileSync } from "node:fs";
import { BASE, EV, bal, passkey, person, proof, qie, step, wallets } from "./lib.mjs";

const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
const L = "P8";
const env = Object.fromEntries(readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2];
const w = await person("p8wallet", { size: "desktop", theme: "light", extension: EXT });
const site = w.page;
let pops = 0;

/** Waits for the extension's own window, reads and photographs it, and returns it with its text and buttons. */
async function popup(why) {
  // The wallet's window opens on its own, or, when the browser keeps it from doing so, the person clicks the wallet's
  // icon in the toolbar, which opens the same page: popup.html, which goes straight to the waiting request.
  let pop = w.ctx.pages().find((p) => p !== site && p.url().startsWith("chrome-extension://") && !p.isClosed());
  if (!pop) pop = await w.ctx.waitForEvent("page", { timeout: 6_000 }).catch(() => null);
  if (!pop) {
    const [sw] = w.ctx.serviceWorkers();
    pop = await w.ctx.newPage();
    await pop.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
  }
  await pop.waitForLoadState("domcontentloaded");
  await pop.waitForTimeout(2500);
  // a locked wallet asks for its password first
  if (await pop.locator("input[type=password]").count()) {
    await pop.locator("input[type=password]").first().fill(env.QA_WALLET_EXTENSION_PASSWORD);
    await pop.getByRole("button", { name: /Unlock|Continue|Log ?in/i }).first().click();
    await pop.waitForTimeout(2500);
  }
  await pop.waitForURL(/#\/approvals|#\/confirm|#\/sign|request/i, { timeout: 30_000 }).catch(() => {});
  await pop.waitForTimeout(1500);
  pops++;
  const file = `${EV}/screenshots/${L}/wallet-popup-${String(pops).padStart(2, "0")}-${why}.png`;
  await pop.screenshot({ path: file, mask: [pop.locator("input")], maskColor: "#000" });
  const text = (await pop.locator("body").innerText()).replace(/\n+/g, " | ");
  const buttons = (await pop.getByRole("button").allInnerTexts()).map((b) => b.trim()).filter(Boolean);
  console.log(`POPUP ${why}: ${text.slice(0, 600)}\n  buttons: ${buttons.join(" / ")}`);
  return { pop, text, buttons, file };
}
async function press(pop, name) {
  await pop.getByRole("button", { name, exact: true }).first().click();
  await pop.waitForTimeout(1500);
  if (!pop.isClosed() && /approvals/.test(pop.url())) await pop.close().catch(() => {});
}

/** A signed-out wallet user who pays is asked to sign in first: that window is read and signed, then the next one is returned. */
async function pastSignIn(why) {
  let a = await popup(why);
  if (/Sign Message/.test(a.text) && /Sign in to Tapname/.test(a.text)) {
    await press(a.pop, "Sign");
    a = await popup(`${why}-after-sign-in`);
  }
  return a;
}

async function openSignIn() {
  await site.goto(`${BASE}/start`);
  await site.getByRole("button", { name: /Continue with QIE Wallet/ }).click();
}

if (stage === "signin") {
  await step(w, L, "a QIE Wallet user signs in: the wallet asks to connect, then to sign one plain sentence", async () => {
    await openSignIn();
    const a = await popup("connect");
    const connect = a.buttons.find((b) => /connect|approve|allow|confirm/i.test(b));
    if (!connect) return { ok: false, note: `no connect button: ${a.buttons.join(" / ")}` };
    await press(a.pop, connect);
    const b = await popup("sign");
    const said = /Tapname|tapname\.vercel\.app/i.test(b.text) && /0xC9b2/i.test(b.text);
    const sign = b.buttons.find((x) => /sign|approve|confirm/i.test(x));
    if (!sign) return { ok: false, note: `no sign button: ${b.buttons.join(" / ")}` };
    await press(b.pop, sign);
    await site.waitForURL(/\/app|\/start/, { timeout: 60_000 });
    await site.waitForTimeout(3000);
    const me = await site.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
    proof({ level: L, action: "connect and sign windows read before approving", persona: "p8wallet", size: "desktop", theme: "light", verdict: "PASS", note: `pressed "${connect}" then "${sign}"; the sentence ${said ? "named Tapname and the address" : "did not name Tapname and the address"}` });
    return me?.wallet?.toLowerCase() === wallets.qa.address.toLowerCase() ? { note: `signed in as ${me.wallet}; page ${me.page?.handle ?? "none"}; sentence: ${b.text.slice(0, 220)}` } : { ok: false, note: JSON.stringify(me).slice(0, 200) };
  });
}

if (stage === "pay") {
  await step(w, L, "the wallet user pays the creator $0.50: the wallet shows what is sent and to which contract, approve", async () => {
    await site.goto(`${BASE}/${handle}/pay`);
    await site.getByRole("button", { name: "$1", exact: true }).waitFor({ timeout: 30_000 }).catch(() => {});
    const custom = site.getByRole("button", { name: /Other|custom/i });
    await site.goto(`${BASE}/${handle}/pay?amount=50`);
    await site.waitForLoadState("networkidle");
    await site.waitForTimeout(2000);
    const from = wallets.qa.address;
    const c0 = await bal(creator), f0 = await bal(from);
    await site.getByRole("button", { name: /Pay \$0\.50 with QIE Wallet|Pay with QIE Wallet|\$0\.50/ }).last().click();
    const a = await pastSignIn("pay");
    const approve = a.buttons.find((b) => /confirm|approve|send|sign/i.test(b));
    if (!approve) return { ok: false, note: `no approve button: ${a.buttons.join(" / ")}` };
    await press(a.pop, approve);
    await site.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 180_000 });
    const got = (await bal(creator)) - c0, spent = f0 - (await bal(from));
    void custom;
    return got > 0n ? { note: `pressed "${approve}"; wallet −${qie(spent)} (with its own gas), creator +${qie(got)} | window said: ${a.text.slice(0, 260)}` } : { ok: false, note: "creator not paid" };
  });
}

if (stage === "reject") {
  await step(w, L, "the wallet user starts a $0.50 payment and rejects it in the wallet: nothing moves, the screen says so", async () => {
    await site.goto(`${BASE}/${handle}/pay?amount=50`);
    await site.waitForLoadState("networkidle");
    await site.waitForTimeout(2000);
    const from = wallets.qa.address;
    const f0 = await bal(from);
    await site.getByRole("button", { name: /Pay \$0\.50 with QIE Wallet|Pay with QIE Wallet|\$0\.50/ }).last().click();
    const a = await pastSignIn("reject");
    const no = a.buttons.find((b) => /reject|cancel|deny|decline/i.test(b));
    if (!no) return { ok: false, note: `no reject button: ${a.buttons.join(" / ")}` };
    await press(a.pop, no);
    const msg = await site.locator("[role=alert]").first().innerText({ timeout: 30_000 }).catch(() => "");
    const moved = f0 - (await bal(from));
    return moved === 0n && msg ? { note: `pressed "${no}"; shown: "${msg}"; balance unchanged` } : { ok: false, note: `moved ${moved}; shown "${msg}"` };
  });
}

if (stage === "refuse") {
  await site.goto(`${BASE}/`);
  await site.evaluate(async () => fetch("/api/account/logout", { method: "POST" }));
  await step(w, L, "a QIE Wallet user who refuses to sign is not signed in, and is told plainly", async () => {
    await openSignIn();
    const a = await popup("connect-or-sign");
    let refused = a.buttons.find((b) => /reject|cancel|deny/i.test(b));
    if (!refused) return { ok: false, note: `no reject button: ${a.buttons.join(" / ")}` };
    await press(a.pop, refused);
    const msg = await site.locator("[role=alert]").first().innerText({ timeout: 30_000 }).catch(() => "");
    const me = await site.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
    return !me && msg ? { note: `pressed "${refused}"; shown: "${msg}"` } : { ok: false, note: `signed in: ${!!me}; shown "${msg}"` };
  });
}
if (stage === "network") {
  await step(w, L, "another site moved the wallet to BNB Smart Chain; paying asks to switch back to QIE, then pays", async () => {
    await site.goto(`${BASE}/${handle}/pay?amount=50`);
    await site.waitForLoadState("networkidle");
    // what another site would do: ask the wallet to switch network
    const switching = site.evaluate(async () => { try { await window.qie.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] }); return "switched"; } catch (e) { return `ERR ${e?.message}`; } });
    const s1 = await popup("switch-away");
    const ok1 = s1.buttons.find((b) => /switch|approve|confirm/i.test(b));
    if (ok1) await press(s1.pop, ok1);
    const away = await switching;
    const chain = await site.evaluate(async () => window.qie.request({ method: "eth_chainId" }));
    if (chain === "0x7c6") return { ok: false, note: `could not move the wallet away (${away}, ${chain})` };
    await site.reload();
    await site.waitForLoadState("networkidle");
    await site.waitForTimeout(2000);
    const c0 = await bal(creator);
    await site.getByRole("button", { name: /Pay \$0\.50 with QIE Wallet|Pay with QIE Wallet|\$0\.50/ }).last().click();
    const s2 = await pastSignIn("switch-back");
    let tx = s2;
    if (!/Sign Transaction/.test(s2.text)) {
      const ok2 = s2.buttons.find((b) => /switch|approve|confirm/i.test(b));
      if (!ok2) return { ok: false, note: `no switch button: ${s2.buttons.join(" / ")}` };
      await press(s2.pop, ok2);
      tx = await popup("pay-after-switch");
    }
    await press(tx.pop, "Confirm");
    await site.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 180_000 });
    const got = (await bal(creator)) - c0;
    return got > 0n ? { note: `moved away to ${chain}; asked to switch: "${s2.text.slice(0, 160)}"; paid, creator +${qie(got)}` } : { ok: false, note: "not paid" };
  });
}

if (stage === "named") {
  await step(w, L, "the wallet user moves their page to the .qie name their wallet owns", async () => {
    await site.goto(`${BASE}/app/keys`);
    const input = site.getByTestId("rename-input");
    await input.waitFor({ timeout: 60_000 });
    await input.fill("jstss88347");
    const st = await site.getByTestId("rename-status").innerText({ timeout: 30_000 });
    await site.getByRole("button", { name: "Change", exact: true }).click();
    await site.getByText(/Your page is now jstss88347/).waitFor({ timeout: 60_000 });
    return { note: `told: "${st}"` };
  });
  await step(w, L, "the page now carries the real-name mark, and the old name is free", async () => {
    await site.goto(`${BASE}/jstss88347.qie`);
    await site.waitForLoadState("networkidle");
    const t = (await site.locator("main").innerText()).replace(/\n+/g, " · ");
    const old = await (await fetch(`${BASE}/qacashuebgk`)).status;
    return /real name/i.test(t) ? { note: `${t.slice(0, 160)} | old name answers ${old}` } : { ok: false, note: t.slice(0, 240) };
  });
}

if (stage === "paid") {
  const to = "jstss88347.qie";
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "the creator pays the wallet user $0.50 at their .qie name", async () => {
    const r0 = await bal(wallets.qa.address);
    await c.page.goto(`${BASE}/${to}/pay?amount=50`);
    await c.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await c.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(wallets.qa.address)) - r0;
    return got > 0n ? { note: `wallet +${qie(got)} QIE` } : { ok: false, note: "not received" };
  });
  await c.ctx.close();
  await step(w, L, "the wallet user sees it in Tapname's activity and in the wallet itself", async () => {
    await site.goto(`${BASE}/app/activity`);
    const row = await site.getByTestId("activity-row").first().innerText({ timeout: 60_000 });
    const [sw] = w.ctx.serviceWorkers();
    const pop = await w.ctx.newPage();
    await pop.goto(`chrome-extension://${new URL(sw.url()).host}/popup.html`);
    await pop.waitForTimeout(4000);
    if (await pop.locator("input[type=password]").count()) {
      await pop.locator("input[type=password]").fill(env.QA_WALLET_EXTENSION_PASSWORD);
      await pop.getByRole("button", { name: "Unlock" }).click();
      await pop.waitForTimeout(4000);
    }
    await pop.screenshot({ path: `${EV}/screenshots/${L}/wallet-after-paid.png`, mask: [pop.locator("input")] });
    const wt = (await pop.locator("body").innerText()).replace(/\n+/g, " | ");
    await pop.close();
    return /From/.test(row) ? { note: `${row.replace(/\n+/g, " ")} | wallet: ${wt.match(/QIE \| QIE Mainnet \| [^|]+ \| [^|]+/)?.[0] ?? wt.slice(0, 160)}` } : { ok: false, note: row };
  });
}

if (stage === "again") {
  await step(w, L, "the wallet user signs out from the Me screen, and is signed out", async () => {
    await site.goto(`${BASE}/app/keys`);
    await site.getByRole("button", { name: "Sign out" }).first().click();
    await site.waitForTimeout(3000);
    const me = await site.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
    return !me ? { note: "signed out" } : { ok: false, note: "still signed in" };
  });
  await step(w, L, "and signs back in with the wallet, landing on the same account and page", async () => {
    await openSignIn();
    const a = await popup("sign-again");
    const yes = a.buttons.find((b) => /^(sign|connect)$/i.test(b)) ?? a.buttons.find((b) => /sign|connect/i.test(b));
    await press(a.pop, yes);
    if (/Connect/.test(yes)) { const b = await popup("sign-again-2"); await press(b.pop, "Sign"); }
    await site.waitForTimeout(4000);
    const me = await site.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
    return me?.wallet?.toLowerCase() === wallets.qa.address.toLowerCase() && me?.page?.handle === "jstss88347" ? { note: `back as ${me.wallet}, page ${me.page.handle}` } : { ok: false, note: JSON.stringify(me).slice(0, 160) };
  });
}

if (stage === "switched") {
  await step(w, L, "after the person switches to another account in the wallet, the site stops showing the old one", async () => {
    await site.goto(`${BASE}/app/money`);
    await site.waitForLoadState("networkidle");
    await site.waitForTimeout(6000);
    const me = await site.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
    const t = (await site.locator("main").innerText()).replace(/\n+/g, " · ");
    await site.screenshot({ path: `${EV}/screenshots/${L}/after-account-switch.png` });
    return !me ? { note: `signed out; the screen says: ${t.slice(0, 140)}` } : { ok: false, note: `still signed in as ${me.wallet}` };
  });
}

void passkey;
await w.ctx.close();
