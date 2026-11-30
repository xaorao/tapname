// P0: what a judge does first. The visitor's look around, then the judge's path as a newcomer, both sides checked.
import { BASE, D, EV, bal, env, matrix, passkey, person, proof, pub, qie, receipt, receiptCount, saveKey, send, snap, step } from "./lib.mjs";
import { writeFileSync } from "node:fs";

const L = "P0";
const SMOKE = env.MAINNET_SMOKE_ADDRESS;
const only = process.argv[2] || "all"; // "visitor", "judge", or "all"
const runs = Number(process.argv[3] || 1);
const startAt = Number(process.argv[4] || 1);

async function visitor() {
  const v = await person("visitor", { size: "desktop", theme: "light" });
  const p = v.page;
  await step(v, L, "open the home page", async () => {
    await p.goto(BASE + "/");
    await p.getByRole("heading", { level: 1 }).waitFor();
    const h1 = await p.getByRole("heading", { level: 1 }).innerText();
    if (!/Pay anyone by name/.test(h1)) return { ok: false, note: `heading reads "${h1}"` };
    return { note: h1.replace(/\n/g, " ") };
  });
  await step(v, L, "live strip matches the chain", async () => {
    const strip = await p.getByText(/payments with a public receipt/).first().innerText();
    const n = Number((strip.match(/(\d+)/) || [])[1]);
    const count = Number(await receiptCount());
    const held = await bal(D.checkout);
    const heldText = await p.getByText(/held by our checkout/).first().innerText();
    if (n !== count) return { ok: false, note: `strip says ${n}, chain says ${count}` };
    if (held !== 0n || !/0\s*QIE/.test(heldText)) return { ok: false, note: `checkout holds ${qie(held)}; strip "${heldText}"` };
    return { note: `${n} receipts on chain and on screen; checkout holds 0` };
  });
  for (const [name, id] of [["How it works", "how"], ["Our promise", "promise"], ["Pricing", "honest"], ["Questions", "faq"]]) {
    await step(v, L, `menu: ${name}`, async () => {
      await p.goto(BASE + "/");
      await p.getByRole("navigation").getByRole("link", { name, exact: true }).click();
      await p.waitForTimeout(900);
      const hash = new URL(p.url()).hash;
      const target = hash ? p.locator(hash) : null;
      const inView = target ? await target.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 0; }) : false;
      return inView ? { note: `scrolled to ${hash}` } : { ok: false, note: `link went to "${p.url()}"; section ${id} not in view` };
    }, { label: `menu-${id}` });
  }
  await step(v, L, "name box with a taken name", async () => {
    await p.goto(BASE + "/");
    const box = p.getByRole("textbox").first();
    await box.click();
    await box.pressSequentially("momo", { delay: 60 });
    await p.getByRole("button", { name: /Claim it/ }).first().click();
    await p.waitForTimeout(2500);
    return { note: `went to ${new URL(p.url()).pathname}${new URL(p.url()).search}` };
  });
  await step(v, L, "the demo link on the home page", async () => {
    await p.goto(BASE + "/");
    await p.getByRole("link", { name: /Open it and pay it \$1/ }).click();
    await p.waitForURL(/\/momo$/);
    await p.getByRole("heading", { name: "Momo", level: 1 }).waitFor();
    return { note: "demo page opened" };
  });
  await step(v, L, "proof page numbers match the chain", async () => {
    await p.goto(BASE + "/proof");
    await p.getByText("Live from the chain").waitFor();
    const text = await p.locator("main").innerText();
    const fee = await pub.readContract({ address: D.checkout, abi: [{ type: "function", name: "feeBps", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }], functionName: "feeBps" });
    const count = await receiptCount();
    const checks = [
      [fee === 100n && /fixed in the checkout\s*1%/.test(text), "fee 1%"],
      [/sitting in the checkout\s*0 QIE/.test(text), "checkout 0"],
      [new RegExp(`Receipts written so far\\s*${count}`).test(text), `receipts ${count}`],
      [text.toLowerCase().includes(env.MAINNET_DEPLOYER_ADDRESS.toLowerCase()), "fee wallet"],
    ];
    const bad = checks.filter((c) => !c[0]).map((c) => c[1]);
    return bad.length ? { ok: false, note: `does not match: ${bad.join(", ")}` } : { note: checks.map((c) => c[1]).join(", ") };
  });
  await step(v, L, "proof page: three live attacks refused", async () => {
    const refused = await p.getByTestId("attempt-result").allInnerTexts();
    return refused.length === 3 && refused.every((r) => /^refused/.test(r)) ? { note: refused.join("; ") } : { ok: false, note: `${refused.length} refusals shown: ${refused.join("; ")}` };
  });
  await step(v, L, "proof page: every contract link opens on the explorer", async () => {
    const links = await p.locator('a[href*="mainnet.qie.digital/address/"]').evaluateAll((as) => [...new Set(as.map((a) => a.href))]);
    const bad = [];
    for (const href of links) {
      const addr = href.split("/address/")[1];
      const r = await fetch(`https://mainnet.qie.digital/api/v2/smart-contracts/${addr}`);
      const j = r.ok ? await r.json() : {};
      if (!j.is_verified) bad.push(addr);
    }
    return links.length >= 9 && !bad.length ? { note: `${links.length} links, all source-verified` } : { ok: false, note: `${links.length} links; not verified: ${bad.join(", ")}` };
  });
  for (const [name, path] of [["Good to know", "/limits"], ["Developers", "/developers"], ["Discover", "/discover"], ["Home", "/$"]]) {
    await step(v, L, `footer: ${name}`, async () => {
      await p.goto(BASE + "/proof");
      await p.getByRole("contentinfo").getByRole("link", { name }).click();
      await p.waitForURL(new RegExp(path));
      return { note: `opened ${path}` };
    });
  }
  for (const [path, label] of [["/", "home"], ["/proof", "proof"], ["/momo", "momo"], ["/limits", "limits"], ["/momo/wall", "wall"], ["/momo/ledger", "ledger"]]) await matrix(v, L, path, label);
  await v.ctx.close();
}

async function judge(k) {
  const size = k % 2 ? "phone" : "desktop";
  const theme = k % 4 < 2 ? "light" : "dark";
  const n = await person(`newcomer${k}`, { size, theme });
  const p = n.page;
  await passkey(n);
  const before = { smoke: await bal(SMOKE), fee: await bal(env.MAINNET_DEPLOYER_ADDRESS), float: await bal(env.MAINNET_FLOAT_ADDRESS), count: await receiptCount() };
  let wallet;
  await step(n, L, `judge ${k}: open the demo page`, async () => {
    await p.goto(BASE + "/momo");
    await p.getByRole("heading", { name: "Momo", level: 1 }).waitFor();
    return { note: "Momo's page" };
  });
  await step(n, L, `judge ${k}: tap $1`, async () => {
    await p.getByRole("link", { name: "$1", exact: true }).click();
    await p.waitForURL(/\/momo\/pay/);
    await p.getByTestId("total").waitFor();
    const total = await p.getByTestId("total").innerText();
    const box = await p.locator("main").innerText();
    if (!/Tapname fee \(1%\)\s*\$0\.01/.test(box)) return { ok: false, note: `fee line not as expected; total ${total}` };
    return { note: `asks ${total}, fee $0.01, Momo gets $0.99` };
  });
  await step(n, L, `judge ${k}: smile to pay with no account`, async () => {
    await p.getByRole("button", { name: /Smile to pay/ }).click();
    await p.waitForURL(/\/add-money/, { timeout: 60_000 });
    await p.getByTestId("address").waitFor();
    wallet = (await p.getByTestId("address").innerText()).trim();
    const saved = await saveKey(n);
    return { note: `passkey made (${saved} saved for sweeping); account ${wallet}` };
  });
  await step(n, L, `judge ${k}: take the trial money`, async () => {
    const offer = p.getByRole("button", { name: /Give me \$1\.10 to try it/ });
    await offer.waitFor({ timeout: 30_000 });
    await offer.click();
    await p.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
    const got = await bal(wallet);
    return got > 0n ? { note: `account holds ${qie(got)} QIE on chain` } : { ok: false, note: "nothing arrived on chain" };
  });
  let id;
  await step(n, L, `judge ${k}: pay`, async () => {
    await p.getByRole("link", { name: "Back to pay" }).click();
    await p.waitForURL(/\/momo\/pay/);
    await p.getByRole("button", { name: /Smile to pay/ }).click();
    await p.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    id = p.url().match(/\/r\/(\d+)/)[1];
    return { note: `receipt ${id}` };
  });
  const r = await receipt(id);
  const fee = r.amount / 100n;
  const after = { smoke: await bal(SMOKE), fee: await bal(env.MAINNET_DEPLOYER_ADDRESS), held: await bal(D.checkout), count: await receiptCount() };
  await step(n, L, `judge ${k}: the money on the chain`, async () => {
    const bad = [];
    if (r.payer.toLowerCase() !== wallet.toLowerCase()) bad.push(`payer ${r.payer}`);
    if (r.payee.toLowerCase() !== SMOKE.toLowerCase()) bad.push(`payee ${r.payee}`);
    if (r.fee !== fee) bad.push(`fee ${r.fee} not 1% of ${r.amount}`);
    if (after.smoke - before.smoke !== r.amount - r.fee) bad.push(`owner up ${after.smoke - before.smoke}, expected ${r.amount - r.fee}`);
    if (after.fee - before.fee !== r.fee) bad.push(`fee wallet up ${after.fee - before.fee}, expected ${r.fee}`);
    if (after.held !== 0n) bad.push(`checkout holds ${after.held}`);
    if (after.count !== before.count + 1n) bad.push(`receipts went ${before.count} -> ${after.count}`);
    return bad.length ? { ok: false, note: bad.join("; ") } : { note: `paid ${qie(r.amount)}, owner +${qie(r.amount - r.fee)}, fee +${qie(r.fee)} (exactly 1%), checkout 0` };
  }, { label: `judge-${k}-chain` });
  await step(n, L, `judge ${k}: the receipt matches the chain`, async () => {
    const shown = await p.getByTestId("amount").innerText();
    const want = Number(qie(r.amount)).toFixed(2);
    return shown.includes(want) ? { note: `shows "${shown}"` } : { ok: false, note: `shows "${shown}", chain ${qie(r.amount)}` };
  });
  await step(n, L, `judge ${k}: explorer link`, async () => {
    const href = await p.getByRole("link", { name: /Check it yourself on the QIE explorer/ }).getAttribute("href");
    const tx = href.split("/tx/")[1];
    const rc = await pub.getTransactionReceipt({ hash: tx });
    return rc.status === "success" ? { tx, note: "explorer link is the payment, status success" } : { ok: false, tx, note: rc.status };
  });
  // the one who receives, and anyone watching
  await step(n, L, `judge ${k}: receiver's wall shows it`, async () => {
    await p.goto(BASE + "/momo/wall");
    const short = wallet.slice(0, 6).toLowerCase();
    await p.getByText(new RegExp(short, "i")).first().waitFor({ timeout: 60_000 });
    return { note: `${short}… on Momo's wall` };
  });
  await step(n, L, `judge ${k}: public ledger shows it`, async () => {
    await p.goto(BASE + "/momo/ledger");
    await p.getByText(new RegExp(`No\\. ${id}\\b`)).first().waitFor({ timeout: 60_000 });
    return { note: `No. ${id} on the ledger` };
  });
  // give the owner's takings back to the trial fund so the next newcomer can be served
  const hash = await send("smoke", env.MAINNET_FLOAT_ADDRESS, r.amount - r.fee, `return judge ${k}'s payment to the trial fund`);
  proof({ level: L, action: `judge ${k}: takings returned to the trial fund`, persona: "operator", size: "-", theme: "-", verdict: "PASS", tx: hash });
  writeFileSync(`${EV}/notes/newcomer${k}.json`, JSON.stringify({ wallet, receipt: id }));
  await n.ctx.close();
}

if (only === "visitor" || only === "all") await visitor();
if (only === "judge" || only === "all") for (let k = startAt; k < startAt + runs; k++) await judge(k);
