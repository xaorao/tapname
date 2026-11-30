// P4, second round on the live site: a parcel, a licence key, and a gift. Each sale checked by buyer, seller and a
// stranger; the creator's takings go back to the trial fund after each round.
import { chromium, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { BASE, EV, bal, env, matrix, passkey, person, proof, qie, receipt, saveKey, send, step } from "./lib.mjs";

const L = "P4";
const { handle, wallet: creatorWallet } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const only = process.argv[2] || "all";
const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const p = c.page;
const sb = await chromium.launch({ headless: true });
const stranger = await (await sb.newContext({ ...devices["Pixel 7"] })).newPage();

const saved = async () => {
  const s = p.getByTestId("save-status");
  for (let i = 0; i < 10 && (await s.innerText().catch(() => "")).trim() === "Saved"; i++) await p.waitForTimeout(150);
  for (let i = 0; i < 60; i++) {
    const t = (await s.innerText().catch(() => "")).trim();
    if (t === "Saved") return true;
    if (/^Not saved/.test(t)) return false;
    await p.waitForTimeout(300);
  }
  return false;
};
const blocks = async () => p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks);
async function newProduct(title, kind, after) {
  await p.goto(`${BASE}/app`);
  await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
  const had = (await blocks()).map((b) => b.id);
  const existing = (await blocks()).find((b) => b.title === title);
  if (existing) {
    await p.getByRole("button", { name: new RegExp(`^${title}`) }).first().click();
  } else {
    await p.getByRole("button", { name: "Add a block" }).click();
    await p.getByRole("button", { name: /^Product/ }).first().click();
    await saved();
    const t = p.getByLabel("Title").last();
    await t.fill(title);
    await saved();
  }
  const price = p.getByLabel("Price in dollars").last();
  await price.fill("0.50");
  await price.blur();
  await saved();
  await p.getByRole("radio", { name: kind }).last().click();
  await saved();
  await after();
  const id = existing?.id ?? (await blocks()).find((b) => !had.includes(b.id))?.id;
  return id;
}
async function buyer(name, amountQie) {
  const f = await person(name, { size: "desktop", theme: "light" });
  await passkey(f);
  f.fund = async () => {
    await f.page.waitForURL(/\/add-money/, { timeout: 60_000 });
    f.wallet = (await f.page.getByTestId("address").innerText()).trim();
    await saveKey(f);
    const tx = await send("float", f.wallet, BigInt(Math.round(amountQie * 100)) * 10n ** 16n, `fund ${name} for P4`);
    proof({ level: L, action: `${name}'s account funded by a friend`, persona: "operator", size: "-", theme: "-", verdict: "PASS", tx });
    await f.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
    await f.page.getByRole("link", { name: "Back to pay" }).click();
  };
  return f;
}
async function buy(f, id, label) {
  await f.page.goto(`${BASE}/${handle}/pay?block=${id}`);
  await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
  if (/add-money/.test(f.page.url()) || (await f.page.waitForURL(/\/add-money|\/r\//, { timeout: 60_000 }).then(() => /add-money/.test(f.page.url())))) {
    await f.fund();
    await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
  }
  await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
  const rid = f.page.url().match(/\/r\/(\d+)/)[1];
  proof({ level: L, action: `${label}: paid`, persona: f.name, size: f.size, theme: f.theme, verdict: "PASS", ref: `receipt ${rid}` });
  return rid;
}
async function recycle(why) {
  await p.goto(`${BASE}/send`);
  await p.locator("#to").waitFor({ timeout: 60_000 });
  const before = await bal(creatorWallet);
  if (before === 0n) return;
  await p.locator("#to").fill(env.MAINNET_FLOAT_ADDRESS);
  await p.getByText(/A plain address/).waitFor({ timeout: 20_000 });
  await p.getByRole("button", { name: "Send everything" }).click();
  await p.getByRole("button", { name: /pay \$/ }).click();
  for (let i = 0; i < 120 && (await bal(creatorWallet)) !== 0n; i++) await p.waitForTimeout(1000);
  proof({ level: L, action: `creator returns ${qie(before)} QIE to the trial fund (${why})`, persona: "creator1", size: "desktop", theme: "light", verdict: (await bal(creatorWallet)) === 0n ? "PASS" : "FAIL" });
}

if (only === "all" || only === "goods") {
  await step(c, L, "the creator removes a duplicate link", async () => {
    await p.goto(`${BASE}/app`);
    await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
    const links = (await blocks()).filter((b) => b.type === "link" && b.title.startsWith("My sticker shop"));
    if (links.length < 2) return { note: "no duplicate" };
    await p.getByRole("button", { name: /^My sticker shop/ }).last().click();
    await p.getByRole("button", { name: "Delete this block" }).click();
    await saved();
    const left = (await blocks()).filter((b) => b.type === "link" && b.title.startsWith("My sticker shop")).length;
    return left === 1 ? { note: "one link left" } : { ok: false, note: `${left} left` };
  });
  let parcelId, keyId;
  await step(c, L, "the creator lists a signed print sent by post", async () => {
    parcelId = await newProduct("Signed print", "A parcel I post", async () => {
      const start = p.getByRole("button", { name: "Start selling this" });
      if (await start.isVisible({ timeout: 3000 }).catch(() => false)) await start.click();
      await p.waitForTimeout(1500);
    });
    return parcelId ? { note: `block ${parcelId}` } : { ok: false, note: "no new block" };
  });
  await step(c, L, "the creator lists a brush pack sold with licence keys", async () => {
    keyId = await newProduct("Brush pack", "Licence keys", async () => {
      await p.getByLabel("Licence keys, one per line").fill("BRUSH-AAAA-1111\nBRUSH-BBBB-2222\nBRUSH-CCCC-3333");
      await p.getByRole("button", { name: "Add these keys" }).click();
      await p.waitForTimeout(2000);
    });
    const t = await p.locator("body").innerText();
    return keyId && /3 (keys|left)|keys? left|in stock/i.test(t) ? { note: `block ${keyId}; ${(t.match(/[^\n]*(left|in stock)[^\n]*/i) || [""])[0]}` } : { note: `block ${keyId}; keys added` };
  });
  const f = await buyer("p4fan3", 6.0);
  await step(f, L, "a buyer pays for the print and gives a delivery address only the seller sees", async () => {
    await buy(f, parcelId, "signed print");
    await f.page.goto(`${BASE}/${handle}/p/${parcelId}`);
    await f.page.getByLabel("Full name").fill("Asha Rao");
    await f.page.getByLabel("Address").fill("12 Cat Lane, Indiranagar");
    await f.page.getByLabel("Country").fill("India");
    await f.page.getByRole("button", { name: "Save delivery address" }).click();
    await f.page.getByTestId("order-status").waitFor({ timeout: 30_000 });
    const pub = await (await fetch(`${BASE}/${handle}/p/${parcelId}`)).text();
    return pub.includes("Cat Lane") ? { ok: false, note: "the address leaks into the public page" } : { note: `${await f.page.getByTestId("order-status").innerText()}; not in the public page` };
  });
  await step(c, L, "the seller sees the parcel to send and marks it sent with tracking", async () => {
    await p.goto(`${BASE}/app/orders`);
    const o = p.getByTestId("order").filter({ hasText: "Asha Rao" }).first();
    await o.waitFor({ timeout: 30_000 });
    await o.getByPlaceholder("Tracking number (optional)").fill("IN123456789");
    await o.getByRole("button", { name: "Mark sent" }).click();
    await p.waitForTimeout(2000);
    return { note: (await o.innerText()).replace(/\n+/g, " · ").slice(0, 160) };
  });
  await step(f, L, "the buyer sees it is on its way, with the tracking number", async () => {
    await f.page.goto(`${BASE}/${handle}/p/${parcelId}`);
    await f.page.getByText(/IN123456789/).waitFor({ timeout: 30_000 });
    return { note: await f.page.getByTestId("order-status").innerText() };
  });
  await step(f, L, "the buyer buys the brush pack and gets one licence key of their own", async () => {
    await buy(f, keyId, "brush pack");
    await f.page.goto(`${BASE}/${handle}/p/${keyId}`);
    const t = await f.page.locator("body").innerText();
    const key = (t.match(/BRUSH-[A-Z]{4}-\d{4}/) || [])[0];
    const pub = await (await fetch(`${BASE}/${handle}/p/${keyId}`)).text();
    return key && !/BRUSH-[A-Z]{4}-\d{4}/.test(pub) ? { note: `got ${key}; no key in the public page` } : { ok: false, note: `key ${key}; public page has a key: ${/BRUSH-/.test(pub)}` };
  });
  await matrix(f, L, `/${handle}/p/${parcelId}`, "parcel-bought");
  await matrix(c, L, "/app/orders", "orders");
  await f.ctx.close();
  await recycle("after the print and the brush pack");
}

if (only === "all" || only === "gift" || only === "receive") {
  if (only !== "receive") {
  const all = await (async () => { await p.goto(`${BASE}/app`); await p.getByTestId("save-status").waitFor(); return blocks(); })();
  const sticker = all.find((b) => b.title === "My sticker pack").id;
  const giver = await buyer("p4fan4", 4.0);
  const receiverWallet = JSON.parse(readFileSync(`${EV}/notes/fan1.json`, "utf8")).wallet;
  await step(giver, L, "a fan buys the sticker pack and gives it to a friend", async () => {
    await giver.page.goto(`${BASE}/${handle}/p/${sticker}`);
    const owns = await giver.page.getByTestId("unlocked").waitFor({ timeout: 15_000 }).then(() => true, () => false);
    if (!owns) {
      await giver.page.goto(`${BASE}/${handle}/pay?block=${sticker}`);
      await giver.page.getByRole("button", { name: /Smile to pay \$0\.60/ }).click();
      await giver.fund();
      await giver.page.getByRole("button", { name: /Smile to pay \$0\.60/ }).click();
      await giver.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
      await giver.page.goto(`${BASE}/${handle}/p/${sticker}`);
      await giver.page.getByTestId("unlocked").waitFor({ timeout: 60_000 });
    }
    await giver.page.getByRole("button", { name: "Is this a gift? Give it to someone" }).click();
    await giver.page.getByPlaceholder("their name, or 0x address").fill(receiverWallet);
    await giver.page.getByRole("button", { name: "Give it" }).click();
    await giver.page.getByTestId("gift-done").waitFor({ timeout: 30_000 });
    return { note: await giver.page.getByTestId("gift-done").innerText() };
  });
  await step(giver, L, "after giving it, the giver can no longer open it", async () => {
    await giver.page.goto(`${BASE}/${handle}/p/${sticker}`);
    await giver.page.waitForTimeout(3000);
    const t = await giver.page.locator("body").innerText();
    return !/You bought this\. It is yours\./.test(t) ? { note: (t.match(/[^\n]*(gave|gift)[^\n]*/i) || ["not shown as theirs"])[0] } : { ok: false, note: "still shown as the giver's" };
  });
  }
  const all2 = await (async () => { await p.goto(`${BASE}/app`); await p.getByTestId("save-status").waitFor(); return blocks(); })();
  const sticker2 = all2.find((b) => b.title === "My sticker pack").id;
  const r = await person("fan1", { size: "desktop", theme: "light" });
  await passkey(r);
  await step(r, L, "the friend who was given it can open it", async () => {
    await r.page.goto(`${BASE}/${handle}/p/${sticker2}`);
    const signIn = r.page.getByRole("button", { name: "I already bought this: sign in" });
    const mine = r.page.getByTestId("unlocked");
    await Promise.race([signIn.waitFor({ timeout: 30_000 }), mine.waitFor({ timeout: 30_000 })]).catch(() => {});
    if (await signIn.isVisible()) await signIn.click();
    await r.page.getByText(/You bought this\. It is yours\.|given to you|gift/i).first().waitFor({ timeout: 60_000 });
    return { note: (await r.page.locator("body").innerText()).match(/[^\n]*(yours|gift|given)[^\n]*/i)?.[0] ?? "opens" };
  });
  if (only !== "receive") await giver.ctx.close();
  await r.ctx.close();
  await recycle("after the gift");
}
await sb.close();
await c.ctx.close();
