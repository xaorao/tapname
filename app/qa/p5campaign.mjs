// P5 on the live site: an all-or-nothing campaign that misses its goal. The creator starts it on the chain, a fan
// pledges, a stranger watches, and after the end every pledge goes back by itself.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BASE, D, EV, bal, matrix, passkey, person, proof, pub, qie, saveKey, send, step } from "./lib.mjs";

const L = "P5";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2] || "start"; // "start" now, "after" once it has ended
const state = `${EV}/notes/p5-campaign.json`;

if (stage === "start" || stage === "pledge") {
  let blockId = stage === "pledge" ? JSON.parse(readFileSync(state, "utf8")).blockId : null;
  const ends = new Date(Date.now() + 45 * 60_000);
  ends.setSeconds(0, 0);
  const local = `${ends.getFullYear()}-${String(ends.getMonth() + 1).padStart(2, "0")}-${String(ends.getDate()).padStart(2, "0")}T${String(ends.getHours()).padStart(2, "0")}:${String(ends.getMinutes()).padStart(2, "0")}`;
  if (stage === "start") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  const p = c.page;
  await step(c, L, "the creator sets a $5 goal ending in 45 minutes and starts the campaign on the chain", async () => {
    await p.goto(`${BASE}/app`);
    await p.getByTestId("save-status").waitFor({ timeout: 60_000 });
    await p.getByRole("button", { name: /^Help me print my zine/ }).first().click();
    const goal = p.getByLabel("Goal in dollars");
    await goal.fill("5");
    await goal.blur();
    await p.getByLabel("Campaign end").fill(local);
    await p.getByLabel("Campaign end").blur();
    await p.waitForTimeout(2500);
    blockId = (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)).find((b) => b.title === "Help me print my zine").id;
    const before = await pub.getBalance({ address: D.campaigns });
    await p.getByRole("button", { name: "Start the campaign" }).click();
    await p.getByText(/started|is live|Backers/i).first().waitFor({ timeout: 120_000 });
    return { note: `block ${blockId}; ends ${local} local; campaigns contract holds ${qie(before)} QIE` };
  });
  await step(c, L, "the started campaign now shows on the public page", async () => {
    let listed = false;
    for (let i = 0; i < 30 && !listed; i++) { listed = (await (await fetch(`${BASE}/${handle}`)).text()).includes("Help me print my zine"); if (!listed) await p.waitForTimeout(2000); }
    return listed ? { note: "listed for visitors once the start was recorded" } : { ok: false, note: "still hidden after a minute" };
  });
  await c.ctx.close();
  }
  const f = await person(process.env.QA_BACKER || "p5backer", { size: "desktop", theme: "dark" });
  await passkey(f);
  let wallet, pledged;
  await step(f, L, "a fan pledges $0.50", async () => {
    await f.page.goto(`${BASE}/${handle}/fund/${blockId}`);
    await f.page.getByTestId("campaign").waitFor({ timeout: 30_000 });
    await f.page.goto(`${BASE}/${handle}/fund/${blockId}/pledge?amount=50`);
    await f.page.getByRole("button", { name: /Smile to pledge|Smile to pay/ }).click();
    await f.page.waitForURL(/\/add-money/, { timeout: 60_000 });
    wallet = (await f.page.getByTestId("address").innerText()).trim();
    await saveKey(f);
    const tx = await send("float", wallet, 4n * 10n ** 18n, "fund the backer for P5");
    proof({ level: L, action: "the backer's account funded by a friend", persona: "operator", size: "-", theme: "-", verdict: "PASS", tx });
    await f.page.getByTestId("pocket").getByText(/The money arrived/).waitFor({ timeout: 120_000 });
    await f.page.getByRole("link", { name: "Back to pay" }).click();
    const before = await bal(wallet);
    const held = await pub.getBalance({ address: D.campaigns });
    await f.page.getByRole("button", { name: /Smile to pledge|Smile to pay/ }).click();
    await f.page.waitForURL(/\/fund\/|\/r\//, { timeout: 120_000 });
    await f.page.waitForTimeout(4000);
    pledged = before - (await bal(wallet));
    const heldAfter = await pub.getBalance({ address: D.campaigns });
    return heldAfter - held === pledged && pledged > 0n ? { note: `pledged ${qie(pledged)} QIE; the campaigns contract now holds it (+${qie(heldAfter - held)})` } : { ok: false, note: `spent ${pledged}; contract +${heldAfter - held}` };
  });
  await step(f, L, "the backer sees their pledge held, and the progress", async () => {
    await f.page.goto(`${BASE}/${handle}/fund/${blockId}`);
    await f.page.getByTestId("my-pledge").waitFor({ timeout: 60_000 });
    return { note: (await f.page.getByTestId("campaign").innerText()).replace(/\n+/g, " · ").slice(0, 200) + " | " + (await f.page.getByTestId("my-pledge").innerText()).replace(/\n+/g, " · ") };
  });
  await matrix(f, L, `/${handle}/fund/${blockId}`, "campaign-running");
  const prev = existsSync(state) ? JSON.parse(readFileSync(state, "utf8")) : {};
  writeFileSync(state, JSON.stringify({ ...prev, blockId, backer: wallet, backerName: f.name, pledged: pledged?.toString(), ...(stage === "start" ? { endsAt: ends.toISOString() } : {}) }));
  await f.ctx.close();
}

if (stage === "after") {
  const s = JSON.parse(readFileSync(state, "utf8"));
  const f = await person(s.backerName || "p5backer", { size: "desktop", theme: "dark" });
  await passkey(f);
  await step(f, L, "after the end, the goal missed: the backer's pledge came back by itself", async () => {
    await f.page.goto(`${BASE}/${handle}/fund/${s.blockId}`);
    await f.page.getByTestId("campaign").waitFor({ timeout: 30_000 });
    let st = "";
    for (let i = 0; i < 60; i++) {
      st = (await f.page.getByTestId("my-pledge").getAttribute("data-state").catch(() => "")) ?? "";
      if (st === "refunded") break;
      await f.page.waitForTimeout(10_000);
      await f.page.reload();
    }
    const outcome = await f.page.getByTestId("campaign").getAttribute("data-outcome");
    const b = await bal(s.backer);
    return st === "refunded" ? { note: `outcome ${outcome}; pledge ${st}; backer holds ${qie(b)} QIE` } : { ok: false, note: `outcome ${outcome}; pledge state "${st}"` };
  });
  await matrix(f, L, `/${handle}/fund/${s.blockId}`, "campaign-missed");
  await f.ctx.close();
}
