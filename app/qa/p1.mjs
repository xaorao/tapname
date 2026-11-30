// P1: money is right. The smallest payment in QIE with a balance exactly equal to the price, a payment in QUSDC, and
// a payment in QIE swapped into exact QUSDC for a page that asks for dollars. Payer, receiver and stranger each checked.
import { chromium } from "@playwright/test";
import { BASE, D, EV, bal, env, matrix, passkey, person, proof, pub, qie, qusdc, receipt, receiptCount, saveKey, send, sendQusdc, standInWallet, step } from "./lib.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { parseEther } from "viem";

const L = "P1";
const SMOKE = env.MAINNET_SMOKE_ADDRESS;
const FEE = env.MAINNET_DEPLOYER_ADDRESS;
const QA = readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8");
const only = process.argv[2] || "all";

const totalWei = (t) => parseEther(t.replace(/[^0-9.]/g, ""));
const usdc = (n) => (Number(n) / 1e6).toFixed(6);

async function openPayFor(who, slug, cents) {
  const p = who.page;
  await p.goto(`${BASE}/${slug}/pay`);
  await p.getByRole("button", { name: "Other", exact: true }).click();
  const box = p.getByLabel("Amount in dollars");
  await box.fill("");
  await box.pressSequentially((cents / 100).toFixed(2), { delay: 80 });
  await p.waitForTimeout(800);
  return (await p.getByTestId("total").innerText()).trim();
}

/** A newcomer's account gets made by the pay button; the operator, as a friend, then sends it money. */
async function newAccount(who, slug, cents) {
  await openPayFor(who, slug, cents);
  await who.page.getByRole("button", { name: /Smile to pay/ }).click();
  await who.page.waitForURL(/\/add-money/, { timeout: 60_000 });
  await who.page.getByTestId("address").waitFor();
  const wallet = (await who.page.getByTestId("address").innerText()).trim();
  await saveKey(who);
  return wallet;
}

async function qieSmallest() {
  const f = await person("fan1", { size: "phone", theme: "dark" });
  await passkey(f);
  let total, wallet;
  await step(f, L, "$0.49 is refused before anything is signed", async () => {
    await openPayFor(f, "momo", 49);
    const btn = f.page.getByRole("button", { name: /Smile to pay/ });
    const text = await f.page.locator("main").innerText();
    const disabled = await btn.isDisabled();
    const hint = (text.match(/\$0\.50 to \$500/) || [""])[0];
    return disabled ? { note: `pay button disabled; hint "${hint}"` } : { ok: false, note: "a $0.49 payment can be started" };
  });
  await step(f, L, "$0.50 in QIE: the pay screen", async () => {
    total = await openPayFor(f, "momo", 50);
    const text = await f.page.locator("main").innerText();
    return /Tapname fee \(1%\)\s*\$0\.01|\$0\.00/.test(text) ? { note: `asks ${total}` } : { note: `asks ${total}; fee line: ${text.match(/Tapname fee[^\n]*\n?[^\n]*/)?.[0]}` };
  });
  await step(f, L, "$0.50: no account yet, so the pocket screen", async () => {
    wallet = await newAccount(f, "momo", 50);
    return { note: `account ${wallet}` };
  });
  const exact = totalWei(total);
  await step(f, L, "a friend sends exactly the price", async () => {
    const tx = await send("float", wallet, exact, "fund fan1 with exactly the price of $0.50");
    await f.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
    const b = await bal(wallet);
    return b === exact ? { tx, note: `account holds exactly ${qie(b)} QIE, the price` } : { ok: false, tx, note: `holds ${b}, price ${exact}` };
  });
  const before = { owner: await bal(SMOKE), fee: await bal(FEE), n: await receiptCount() };
  let id;
  await step(f, L, "pay $0.50 with a balance exactly equal to the price", async () => {
    await f.page.getByRole("link", { name: "Back to pay" }).click();
    await f.page.waitForURL(/\/momo\/pay/);
    await f.page.getByRole("button", { name: "Other", exact: true }).click().catch(() => {});
    const box = f.page.getByLabel("Amount in dollars");
    if ((await box.inputValue().catch(() => "")) !== "0.50") { await box.fill(""); await box.pressSequentially("0.50", { delay: 80 }); }
    await f.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = f.page.url().match(/\/r\/(\d+)/)[1];
    return { note: `receipt ${id}` };
  });
  const r = await receipt(id);
  await step(f, L, "$0.50 in QIE: every wei accounted for", async () => {
    const after = { owner: await bal(SMOKE), fee: await bal(FEE), payer: await bal(wallet), held: await bal(D.checkout) };
    const bad = [];
    if (r.amount !== exact) bad.push(`paid ${r.amount}, shown ${exact}`);
    if (r.fee !== (r.amount * 100n) / 10_000n) bad.push(`fee ${r.fee} is not 1% of ${r.amount}`);
    if (after.owner - before.owner !== r.amount - r.fee) bad.push(`owner +${after.owner - before.owner}`);
    if (after.fee - before.fee !== r.fee) bad.push(`fee wallet +${after.fee - before.fee}`);
    if (after.payer !== 0n) bad.push(`payer left with ${after.payer}`);
    if (after.held !== 0n) bad.push(`checkout holds ${after.held}`);
    return bad.length ? { ok: false, note: bad.join("; ") } : { note: `payer ${qie(exact)} → 0; owner +${qie(r.amount - r.fee)}; fee +${qie(r.fee)} = 1% to the wei; checkout 0` };
  }, { label: "qie-chain" });
  await step(f, L, "$0.50 in QIE: the payer's receipt shows the same", async () => {
    const shown = await f.page.getByTestId("amount").innerText();
    return shown.includes(qie(r.amount).replace(/0+$/, "").replace(/\.$/, "")) ? { note: shown } : { ok: false, note: `shows ${shown}, chain ${qie(r.amount)}` };
  });
  await f.ctx.close();
  writeFileSync(`${EV}/notes/fan1.json`, JSON.stringify({ wallet, receipt: id }));
  return id;
}

async function inQusdc() {
  const f = await person("fan2", { size: "desktop", theme: "light" });
  await passkey(f);
  const wallet = await newAccount(f, "momo", 50);
  proof({ level: L, action: "QUSDC payer's account made", persona: "fan2", size: f.size, theme: f.theme, verdict: "PASS", note: wallet });
  const amount = 500_000n;
  const tx = await sendQusdc("smoke", wallet, amount, "fund fan2 with 0.50 QUSDC");
  proof({ level: L, action: "a friend sends 0.50 QUSDC", persona: "operator", size: "-", theme: "-", verdict: (await qusdc(wallet)) === amount ? "PASS" : "FAIL", tx });
  const before = { owner: await qusdc(SMOKE), fee: await qusdc(FEE) };
  let id;
  await step(f, L, "the pay screen offers dollars to a QUSDC holder", async () => {
    await openPayFor(f, "momo", 50);
    const choice = f.page.getByTestId("pay-qusdc");
    await choice.waitFor({ timeout: 30_000 });
    await choice.click();
    const text = await f.page.locator("main").innerText();
    return { note: (text.match(/You hold[^\n]*/) || [""])[0] + " · " + (await f.page.getByTestId("total").innerText()) };
  });
  await step(f, L, "pay $0.50 in QUSDC", async () => {
    await f.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = f.page.url().match(/\/r\/(\d+)/)[1];
    return { note: `receipt ${id}` };
  });
  const r = await receipt(id);
  await step(f, L, "$0.50 in QUSDC: every unit accounted for", async () => {
    const after = { owner: await qusdc(SMOKE), fee: await qusdc(FEE), payer: await qusdc(wallet), held: await qusdc(D.checkout), heldQie: await bal(D.checkout) };
    const bad = [];
    if (r.token.toLowerCase() !== D.qusdc.toLowerCase()) bad.push(`token ${r.token}`);
    if (r.amount !== amount) bad.push(`amount ${r.amount}`);
    if (r.fee !== 5_000n) bad.push(`fee ${r.fee}`);
    if (after.owner - before.owner !== 495_000n) bad.push(`owner +${after.owner - before.owner}`);
    if (after.fee - before.fee !== 5_000n) bad.push(`fee wallet +${after.fee - before.fee}`);
    if (after.payer !== 0n) bad.push(`payer left ${after.payer}`);
    if (after.held !== 0n || after.heldQie !== 0n) bad.push(`checkout holds ${after.held} QUSDC, ${after.heldQie} QIE`);
    return bad.length ? { ok: false, note: bad.join("; ") } : { note: "payer 0.50 → 0; owner +0.495; fee +0.005 = 1%; checkout 0 QUSDC and 0 QIE" };
  }, { label: "qusdc-chain" });
  await step(f, L, "$0.50 in QUSDC: the receipt shows dollars", async () => {
    const shown = await f.page.getByTestId("amount").innerText();
    return /0\.50 QUSDC/.test(shown) ? { note: shown } : { ok: false, note: shown };
  });
  await f.ctx.close();
  return id;
}

async function swapped() {
  // the receiver: a page owned by a wallet we hold, asking to be paid in dollars
  const c = await person("cashier", { size: "desktop", theme: "dark" });
  const key = QA.match(/QA_WALLET_MNEMONIC="([^"]+)"/)[1];
  const { mnemonicToAccount } = await import("viem/accounts");
  const acct = mnemonicToAccount(key);
  const pk = `0x${Buffer.from(acct.getHdKey().privateKey).toString("hex")}`;
  const w = await standInWallet(c, pk);
  const handle = process.env.QA_CASH || `qacash${Date.now().toString(36).slice(-5)}`;
  if (process.env.QA_CASH) {
    await step(c, L, "the receiver signs back in with the wallet", async () => {
      await c.page.goto(`${BASE}/app`);
      const btn = c.page.getByRole("button", { name: /with QIE Wallet/ }).first();
      if (await btn.isVisible({ timeout: 8000 }).catch(() => false)) await btn.click();
      await c.page.getByRole("checkbox", { name: /Get paid in dollars/ }).waitFor({ timeout: 60_000 });
      return { note: `signed in as ${w.address}, page ${handle}` };
    });
  } else await step(c, L, "the receiver claims a page with a wallet", async () => {
    await c.page.goto(`${BASE}/start`);
    const box = c.page.locator("#handle");
    await box.pressSequentially(handle, { delay: 50 });
    await c.page.getByRole("button", { name: /Continue with QIE Wallet/ }).click();
    await c.page.getByRole("button", { name: /Claim this name/ }).click({ timeout: 60_000 });
    await c.page.waitForURL(/\/app/, { timeout: 60_000 });
    return { note: `${handle} owned by ${w.address}; wallet was asked to sign: ${w.asked.map((a) => a.method).join(", ")}` };
  });
  await step(c, L, "the receiver asks to be paid in dollars", async () => {
    const box = c.page.getByRole("checkbox", { name: /Get paid in dollars/ });
    await box.check();
    await c.page.getByText("Saved").first().waitFor({ timeout: 30_000 });
    const row = await (await fetch(`${BASE}/api/v1/names/${handle}`)).json();
    return row.error ? { ok: false, note: row.error } : { note: `saved; public record says ${JSON.stringify(row).slice(0, 140)}` };
  });
  const f = await person(process.env.FAN3 || "fan3", { size: "phone", theme: "light" });
  await passkey(f);
  let total;
  await step(f, L, "the pay screen explains the swap", async () => {
    total = await openPayFor(f, handle, 50);
    const note = await f.page.getByTestId("swap-note").innerText().catch(() => "");
    const box = await f.page.locator("main").innerText();
    return /in QUSDC/.test(box) ? { note: `asks ${total}; ${note || "gets line says QUSDC"}` } : { ok: false, note: `asks ${total}; no dollars wording` };
  });
  const wallet = await newAccount(f, handle, 50);
  const tx0 = await send("float", wallet, totalWei(total), "fund fan3 with the swap payment's price");
  await f.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
  proof({ level: L, action: "a friend sends the swap payment's price", persona: "operator", size: "-", theme: "-", verdict: "PASS", tx: tx0 });
  const before = { owner: await qusdc(w.address), fee: await qusdc(FEE), payer: await bal(wallet) };
  let id;
  await step(f, L, "pay $0.50 in QIE, received as QUSDC", async () => {
    await f.page.getByRole("link", { name: "Back to pay" }).click();
    await f.page.waitForURL(new RegExp(`/${handle}/pay`));
    const box = f.page.getByLabel("Amount in dollars");
    if (!(await box.isVisible().catch(() => false))) await f.page.getByRole("button", { name: "Other", exact: true }).click();
    if ((await box.inputValue()) !== "0.50") { await box.fill(""); await box.pressSequentially("0.50", { delay: 80 }); }
    await f.page.getByRole("button", { name: /Smile to pay/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = f.page.url().match(/\/r\/(\d+)/)[1];
    return { note: `receipt ${id}` };
  });
  const r = await receipt(id);
  await step(f, L, "swap: the receiver gets exact dollars, nothing is left behind", async () => {
    const after = { owner: await qusdc(w.address), fee: await qusdc(FEE), payer: await bal(wallet), held: await qusdc(D.checkout), heldQie: await bal(D.checkout) };
    const spent = before.payer - after.payer;
    const bad = [];
    if (r.token.toLowerCase() !== D.qusdc.toLowerCase()) bad.push(`token ${r.token}`);
    if (r.amount !== 500_000n) bad.push(`amount ${r.amount}`);
    if (after.owner - before.owner !== r.amount - r.fee) bad.push(`owner +${after.owner - before.owner}`);
    if (r.fee !== 5_000n || after.fee - before.fee !== 5_000n) bad.push(`fee ${r.fee}, fee wallet +${after.fee - before.fee}`);
    if (after.held !== 0n || after.heldQie !== 0n) bad.push(`checkout holds ${after.held} QUSDC, ${after.heldQie} QIE`);
    if (spent > totalWei(total)) bad.push(`payer spent ${spent}, more than shown ${totalWei(total)}`);
    return bad.length ? { ok: false, note: bad.join("; ") } : { note: `payer spent ${qie(spent)} of ${total} QIE (rest stays with them: ${qie(after.payer)}); receiver +${usdc(r.amount - r.fee)} QUSDC; fee +0.005 QUSDC; checkout 0` };
  }, { label: "swap-chain" });
  // the receiver's side, without reloading by hand
  await step(c, L, "the receiver sees the dollars in their money tab", async () => {
    await c.page.goto(`${BASE}/app/money`);
    await c.page.getByText(/0\.50|\$0\.49|0\.495/).first().waitFor({ timeout: 60_000 });
    return { note: (await c.page.locator("main").innerText()).split("\n").slice(0, 8).join(" | ").slice(0, 200) };
  });
  await matrix(c, L, `/r/${id}`, "swap-receipt");
  await matrix(c, L, "/app/money", "receiver-money");
  await f.ctx.close();
  await c.ctx.close();
  writeFileSync(`${EV}/notes/p1-swap.json`, JSON.stringify({ handle, owner: w.address, payer: wallet, receipt: id }));
  return id;
}

async function stranger(ids) {
  const b = await chromium.launch({ headless: process.env.QA_HEADLESS === "1" });
  const s = { name: "stranger", size: "desktop", theme: "light", problems: [], n: 0, allow: [], ctx: await b.newContext({ viewport: { width: 1440, height: 900 } }) };
  s.page = await s.ctx.newPage();
  for (const id of ids) {
    const r = await receipt(id);
    await step(s, L, `a stranger opens receipt ${id}`, async () => {
      await s.page.goto(`${BASE}/r/${id}`);
      await s.page.getByTestId("amount").waitFor();
      const shown = await s.page.getByTestId("amount").innerText();
      const text = await s.page.locator("main").innerText();
      const leaks = /Keep my note private|private note/i.test(text);
      return leaks ? { ok: false, note: "private wording on a public receipt" } : { note: `${shown}; chain amount ${r.amount}, fee ${r.fee}` };
    });
  }
  await b.close();
}

const ids = [];
if (only === "all" || only === "qie") ids.push(await qieSmallest());
if (only === "all" || only === "qusdc") ids.push(await inQusdc());
if (only === "all" || only === "swap") ids.push(await swapped());
await stranger(ids.filter(Boolean));
await send("smoke", env.MAINNET_FLOAT_ADDRESS, "all", "return P1's QIE takings to the trial fund");
