// P4: tips and selling on the live site. Fans pay; the creator receives; a stranger looks. Money is recycled: the
// creator's takings go back to the trial fund after each round.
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

const saved = async (page = p) => {
  const s = page.getByTestId("save-status");
  for (let i = 0; i < 10 && (await s.innerText().catch(() => "")).trim() === "Saved"; i++) await page.waitForTimeout(150);
  for (let i = 0; i < 60; i++) {
    const t = (await s.innerText().catch(() => "")).trim();
    if (t === "Saved") return true;
    if (/^Not saved/.test(t)) return false;
    await page.waitForTimeout(300);
  }
  return false;
};
const open = async (title) => {
  await p.getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  await p.waitForTimeout(400);
};
const blockId = async (title) => (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)).find((b) => b.title === title)?.id;

/** A fan: their own browser and passkey, with an account the operator funds the way a friend would. */
async function fan(name, qieAmount) {
  const f = await person(name, { size: "desktop", theme: "dark" });
  await passkey(f);
  await f.page.goto(`${BASE}/${handle}/pay`);
  await f.page.getByRole("button", { name: "Other", exact: true }).click();
  await f.page.getByLabel("Amount in dollars").pressSequentially("0.50", { delay: 50 });
  await f.page.getByRole("button", { name: /Smile to pay/ }).click();
  await f.page.waitForURL(/\/add-money/, { timeout: 60_000 });
  const w = (await f.page.getByTestId("address").innerText()).trim();
  await saveKey(f);
  const tx = await send("float", w, BigInt(Math.round(qieAmount * 1e6)) * 10n ** 12n, `fund ${name} for P4`);
  proof({ level: L, action: `${name}'s account funded by a friend`, persona: "operator", size: "-", theme: "-", verdict: "PASS", tx });
  await f.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
  f.wallet = w;
  return f;
}
async function recycle(why) {
  // the creator empties their takings to the trial fund from the Send screen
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

if (only === "all" || only === "prices") {
  await p.goto(`${BASE}/app`);
  await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await step(c, L, "the creator sets the product to $0.60 and the goal's buttons to $0.50", async () => {
    await open("My sticker pack");
    const price = p.getByLabel("Price in dollars");
    await price.fill("0.60");
    await price.blur();
    if (!(await saved())) return { ok: false, note: await p.getByTestId("save-status").innerText() };
    await open("New drawing tablet");
    const a1 = p.getByLabel("Amount 1").last();
    await a1.fill("0.50");
    await a1.blur();
    return (await saved()) ? { note: "saved" } : { ok: false, note: await p.getByTestId("save-status").innerText() };
  });
  await step(c, L, "a price under $0.50 is refused in plain words", async () => {
    await open("My sticker pack");
    const price = p.getByLabel("Price in dollars");
    await price.fill("0.20");
    await price.blur();
    await p.waitForTimeout(300);
    const why = await price.evaluate((el) => el.validationMessage);
    const back = await price.inputValue();
    return back === "0.6" && why.includes("$0.50 to $500") ? { note: `the box went back to ${back} and said: "${why}"` } : { ok: false, note: `box shows ${back}; message "${why}"` };
  });
  await step(c, L, "a discount code that would take the price under $0.50", async () => {
    await p.goto(`${BASE}/app/codes`);
    await p.getByPlaceholder("FRIENDS20").fill("HALFOFF");
    await p.getByLabel("Percent off").fill("50");
    await p.getByRole("button", { name: "Save code" }).click();
    await p.getByTestId("code").filter({ hasText: "HALFOFF" }).waitFor({ timeout: 20_000 });
    const id = await (async () => { await p.goto(`${BASE}/app`); await p.getByTestId("save-status").waitFor(); return blockId("My sticker pack"); })();
    await stranger.goto(`${BASE}/${handle}/pay?block=${id}`);
    await stranger.getByLabel("Discount code").fill("HALFOFF");
    await stranger.getByRole("button", { name: "Apply" }).click();
    await stranger.waitForTimeout(2500);
    const text = (await stranger.locator("main").innerText()).replace(/\n+/g, " | ");
    const btn = await stranger.getByRole("button", { name: /Smile to pay/ }).innerText();
    return { note: `${btn}; ${(text.match(/[^|]*HALFOFF[^|]*|[^|]*code[^|]*\$[^|]*/i) || [""])[0].slice(0, 160)}` };
  });
}

if (only === "all" || only === "tip") {
  const f1 = await fan("p4fan1", 6.0);
  const before = { creator: await bal(creatorWallet) };
  let id;
  await step(f1, L, "a fan tips $0.50 with a kind note", async () => {
    await f1.page.getByRole("link", { name: "Back to pay" }).click();
    await f1.page.waitForURL(/\/pay/);
    const box = f1.page.getByLabel("Amount in dollars");
    if (!(await box.isVisible().catch(() => false))) await f1.page.getByRole("button", { name: "Other", exact: true }).click();
    if ((await box.inputValue()) !== "0.50") { await box.fill(""); await box.pressSequentially("0.50", { delay: 50 }); }
    await f1.page.getByLabel("Say something nice (optional)").fill("Your sleepy cats made my week 🐾");
    await f1.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f1.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = f1.page.url().match(/\/r\/(\d+)/)[1];
    const r = await receipt(id);
    const got = (await bal(creatorWallet)) - before.creator;
    return got === r.amount - r.fee && r.fee === r.amount / 100n ? { note: `receipt ${id}; creator +${qie(got)} QIE, fee exactly 1%` } : { ok: false, note: `creator +${got}, receipt ${r.amount}/${r.fee}` };
  });
  await step(c, L, "the creator is told at once, and sees the note on their wall", async () => {
    await p.goto(`${BASE}/app/wall`);
    await p.getByText("Your sleepy cats made my week").first().waitFor({ timeout: 60_000 });
    return { note: "note on the creator's wall" };
  });
  await step(c, L, "the creator thanks the fan", async () => {
    await p.getByRole("button", { name: "Say thanks" }).first().click();
    await p.getByPlaceholder("Thank you so much!").fill("Thank you! Pickle says hi 🐱");
    await p.getByRole("button", { name: "Post thanks" }).click();
    await p.getByText("Pickle says hi").first().waitFor({ timeout: 20_000 });
    return { note: "thanks posted" };
  });
  await step(f1, L, "the fan and a stranger see the note and the thanks on the page", async () => {
    await stranger.goto(`${BASE}/${handle}`);
    const t = await stranger.locator("main, body").first().innerText();
    return t.includes("Your sleepy cats made my week") && t.includes("Pickle says hi") ? { note: "both on the public page" } : { ok: false, note: "missing on the public page" };
  });
  await step(f1, L, "the fan pays toward the goal and the bar moves", async () => {
    await f1.page.goto(`${BASE}/${handle}`);
    const before = await f1.page.getByText(/of \$200/).first().innerText();
    await f1.page.getByRole("link", { name: "$0.50", exact: true }).first().click();
    await f1.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f1.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    await stranger.goto(`${BASE}/${handle}`);
    const after = await stranger.getByText(/of \$200/).first().innerText();
    return /\$0\.50 of \$200/.test(after) ? { note: `${before} → ${after}` } : { ok: false, note: `${before} → ${after}` };
  });
  await matrix(c, L, "/app/wall", "creator-wall");
  await matrix(c, L, `/${handle}`, "page-after-tips");
  await f1.ctx.close();
  await recycle("after the tip and the goal");
}

if (only === "all" || only === "buy") {
  const f2 = await person("p4fan2", { size: "desktop", theme: "light" });
  await passkey(f2);
  await p.goto(`${BASE}/app`);
  await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
  const pid = await blockId("My sticker pack");
  let wallet, id;
  await step(f2, L, "a buyer opens the product: the file cannot be reached before paying", async () => {
    await f2.page.goto(`${BASE}/${handle}/p/${pid}`);
    await f2.page.getByTestId("price").waitFor({ timeout: 30_000 });
    const price = await f2.page.getByTestId("price").innerText();
    const prod = await (await fetch(`${BASE}/api/products?owner=${creatorWallet}&block=${pid}`)).json();
    const file = prod.file?.id ? (await fetch(`${BASE}/api/files/${prod.file.id}?owner=${creatorWallet}&block=${pid}`)).status : "no id shown";
    return price === "$0.60" && (file === 401 || file === "no id shown") ? { note: `price ${price}; file address answers ${file} to a stranger` } : { ok: false, note: `price ${price}; file ${file}` };
  });
  await step(f2, L, "the buyer pays $0.60 and the file opens", async () => {
    await f2.page.getByRole("link", { name: /Buy|pay/i }).first().click().catch(() => {});
    if (!/\/pay/.test(f2.page.url())) await f2.page.goto(`${BASE}/${handle}/pay?block=${pid}`);
    await f2.page.getByRole("button", { name: /Smile to pay \$0\.60/ }).click();
    await f2.page.waitForURL(/\/add-money/, { timeout: 60_000 });
    wallet = (await f2.page.getByTestId("address").innerText()).trim();
    await saveKey(f2);
    const tx = await send("float", wallet, 4n * 10n ** 18n, "fund the buyer for P4");
    proof({ level: L, action: "the buyer's account funded by a friend", persona: "operator", size: "-", theme: "-", verdict: "PASS", tx });
    await f2.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
    await f2.page.getByRole("link", { name: "Back to pay" }).click();
    await f2.page.getByRole("button", { name: /Smile to pay \$0\.60/ }).click();
    await f2.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = f2.page.url().match(/\/r\/(\d+)/)[1];
    await f2.page.goto(`${BASE}/${handle}/p/${pid}`);
    await f2.page.getByText("You bought this. It is yours.").waitFor({ timeout: 60_000 });
    const link = f2.page.getByRole("link", { name: /sleepy-cats|Download|Open/ }).first();
    const href = await link.getAttribute("href");
    const bytes = await f2.page.evaluate(async (h) => (await (await fetch(h)).text()), href);
    return bytes.startsWith("QA sticker pack") ? { note: `receipt ${id}; the file opens for the buyer (${bytes.length} bytes)` } : { ok: false, note: `file read: ${bytes.slice(0, 60)}` };
  });
  await step(f2, L, "the purchase is in the buyer's library", async () => {
    await f2.page.goto(`${BASE}/app/library`);
    await f2.page.getByTestId("library-item").filter({ hasText: "My sticker pack" }).first().waitFor({ timeout: 30_000 });
    return { note: "in the library" };
  });
  await step(f2, L, "the buyer leaves a review", async () => {
    await f2.page.goto(`${BASE}/${handle}/p/${pid}`);
    await f2.page.getByRole("radiogroup", { name: "Stars" }).getByRole("radio").nth(4).click();
    await f2.page.getByLabel("Your review").fill("Printed them all. The sleepy one is on my laptop.");
    await f2.page.getByRole("button", { name: "Post my review" }).click();
    await stranger.goto(`${BASE}/${handle}/p/${pid}`);
    await stranger.getByTestId("review").filter({ hasText: "sleepy one is on my laptop" }).waitFor({ timeout: 30_000 });
    return { note: "the review shows to a stranger" };
  });
  await step(c, L, "someone who did not buy cannot review", async () => {
    const r = await stranger.evaluate(async ([o, b]) => (await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, stars: 1, body: "fake" }) })).status, [creatorWallet, pid]);
    return r >= 400 ? { note: `refused with ${r}` } : { ok: false, note: `accepted with ${r}` };
  });
  await step(c, L, "the creator sees the sale in their money tab", async () => {
    await p.goto(`${BASE}/app/money`);
    await p.getByText(/\$0\.60/).first().waitFor({ timeout: 60_000 });
    return { note: (await p.getByTestId("balance").innerText()) + " · " + (await p.getByTestId("balance-parts").innerText()) };
  });
  await matrix(f2, L, `/${handle}/p/${pid}`, "product-bought");
  await matrix(f2, L, "/app/library", "library");
  await f2.ctx.close();
  await recycle("after the sale");
}
await sb.close();
await c.ctx.close();
