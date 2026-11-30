// P5 on the live site: bookings, a paid question and a commission, all held by the escrow contract.
//   setup  the creator prices them at $0.50 and offers two times: one far enough out to cancel, one too close
//   book   a fan books the far time, a second visitor finds it taken, the fan cancels and is refunded,
//          then books the close time, where cancelling is no longer offered
//   ask    the fan asks a question, the creator answers, the fan releases and reads it
//   hire   the fan pays for a two-step commission, the creator delivers step 1, the fan releases it
//   collect (an hour after the close time) the creator collects the booking
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { BASE, D, EV, bal, matrix, passkey, person, pub, qie, step } from "./lib.mjs";

const L = "P5";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const stage = process.argv[2];
const file = `${EV}/notes/p5-held.json`;
const st = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const save = () => writeFileSync(file, JSON.stringify(st, null, 1));
const FAN = process.env.QA_FAN || "p5backer2";
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const blocks = async (p) => (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks));
const escrowHeld = () => pub.getBalance({ address: D.escrow });

async function creatorPage(theme = "light") {
  const c = await person("creator1", { size: "desktop", theme });
  await passkey(c);
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  return c;
}

if (stage === "setup") {
  const c = await creatorPage();
  const p = c.page;
  const far = new Date(Date.now() + 3 * 3600_000); far.setSeconds(0, 0);
  const near = new Date(Date.now() + 50 * 60_000); near.setSeconds(0, 0);
  await step(c, L, "the creator prices a booking at $0.50, free cancel until 1 hour before, and offers two times", async () => {
    await p.getByRole("button", { name: /^Book a session with me/ }).first().click();
    const pr = p.getByLabel("Session price in dollars"); await pr.fill("0.50"); await pr.blur();
    await p.getByLabel("Cancel hours").fill("1");
    for (const d of [far, near]) { await p.getByLabel("A time you offer").fill(local(d)); await p.getByRole("button", { name: "Add time" }).click(); }
    await p.waitForTimeout(3000);
    const b = (await blocks(p)).find((x) => x.type === "booking");
    st.booking = b.id; st.far = b.slots.find((s) => Date.parse(s) === far.getTime()); st.near = b.slots.find((s) => Date.parse(s) === near.getTime());
    return b.price === 50 && b.cancelHours === 1 && st.far && st.near ? { note: `slots ${b.slots.join(", ")}` } : { ok: false, note: JSON.stringify(b) };
  });
  await step(c, L, "the creator prices a question at $0.50 with 1 day to answer", async () => {
    await p.getByRole("button", { name: /^Ask me anything/ }).first().click();
    const pr = p.getByLabel("Answer price in dollars"); await pr.fill("0.50"); await pr.blur();
    await p.getByLabel("Days to answer").fill("1");
    await p.waitForTimeout(3000);
    const b = (await blocks(p)).find((x) => x.type === "ask");
    st.ask = b.id;
    return b.price === 50 && b.days === 1 ? { note: "saved" } : { ok: false, note: JSON.stringify(b) };
  });
  await step(c, L, "the creator makes a two-step commission at $0.50 a step", async () => {
    await p.getByRole("button", { name: /^Commission me/ }).first().click();
    for (const i of [1, 2]) { const s = p.getByLabel(`Step ${i} dollars`); await s.fill("0.50"); await s.blur(); }
    await p.waitForTimeout(3000);
    const b = (await blocks(p)).find((x) => x.type === "commission");
    st.hire = b.id;
    return b.stages.every((s) => s.price === 50) ? { note: b.stages.map((s) => s.title).join(" + ") } : { ok: false, note: JSON.stringify(b.stages) };
  });
  save();
  await c.ctx.close();
}

if (stage === "book") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const p = f.page;
  await p.goto(`${BASE}/`);
  const wallet = (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet));
  st.fan = wallet;
  await step(f, L, "the fan picks the far time and is told the money waits and can come back until 1 hour before", async () => {
    await p.goto(`${BASE}/${handle}/book/${st.booking}`);
    await p.getByTestId("slot").first().waitFor({ timeout: 30_000 });
    await p.goto(`${BASE}/${handle}/book/${st.booking}?slot=${encodeURIComponent(st.far)}`);
    await p.getByText("Your money waits in a locked box").waitFor({ timeout: 30_000 });
    return { note: (await p.locator("main").innerText()).replace(/\n+/g, " · ").slice(0, 400) };
  });
  let held;
  await step(f, L, "the fan pays $0.50: it sits in the escrow contract, not with the creator", async () => {
    const e0 = await escrowHeld(), c0 = await bal(creator), f0 = await bal(wallet);
    await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await p.waitForURL(/\/app\/deals/, { timeout: 120_000 });
    await p.getByTestId("deal").first().waitFor({ timeout: 60_000 });
    held = (await escrowHeld()) - e0;
    const spent = f0 - (await bal(wallet));
    st.heldBooking = held.toString();
    return held > 0n && held === spent && (await bal(creator)) === c0 ? { note: `escrow +${qie(held)} QIE = fan −${qie(spent)}; creator unchanged | ${(await p.getByTestId("deal").first().innerText()).replace(/\n+/g, " · ")}` } : { ok: false, note: `escrow +${held} fan −${spent}` };
  });
  await matrix(f, L, "/app/deals", "booking-held");
  const s = await person("p5stranger", { size: "desktop", theme: "light" });
  await step(s, L, "a second visitor no longer sees the taken time", async () => {
    await s.page.goto(`${BASE}/${handle}/book/${st.booking}`);
    await s.page.waitForLoadState("networkidle");
    const times = await s.page.getByTestId("slot").allInnerTexts();
    const far = new Date(st.far);
    const shown = times.some((t) => t.includes(String(far.getDate())) && t.includes(String(far.getHours() % 12 || 12)));
    await s.page.goto(`${BASE}/${handle}/book/${st.booking}?slot=${encodeURIComponent(st.far)}`);
    const payable = await s.page.getByText("Your money waits in a locked box").isVisible().catch(() => false);
    return !payable ? { note: `open times shown: ${times.join(" | ") || "none"}; a link to the taken time does not open its pay screen` } : { ok: false, note: `taken time still payable; shown ${times.join(" | ")} ${shown}` };
  });
  await s.ctx.close();
  await step(f, L, "the fan cancels inside the window and the exact amount comes back", async () => {
    const f0 = await bal(wallet), e0 = await escrowHeld();
    await p.goto(`${BASE}/app/deals`);
    await p.getByRole("button", { name: "Cancel and get my money back" }).first().click();
    await p.getByTestId("deal").first().getByText(/refunded/i).waitFor({ timeout: 120_000 });
    const back = (await bal(wallet)) - f0, out = e0 - (await escrowHeld());
    return back === held && out === held ? { note: `fan +${qie(back)} QIE; escrow −${qie(out)}` } : { ok: false, note: `fan +${back}, escrow −${out}, held ${held}` };
  });
  await step(f, L, "the cancelled time is open again", async () => {
    await p.goto(`${BASE}/${handle}/book/${st.booking}?slot=${encodeURIComponent(st.far)}`);
    await p.getByText("Your money waits in a locked box").waitFor({ timeout: 30_000 });
    return { note: "pay screen opens for it" };
  });
  await step(f, L, "the fan books the close time: cancelling is not offered, and the screen says so", async () => {
    await p.goto(`${BASE}/${handle}/book/${st.booking}?slot=${encodeURIComponent(st.near)}`);
    await p.getByText("Your money waits in a locked box").waitFor({ timeout: 30_000 });
    const terms = (await p.locator("main").innerText()).replace(/\n+/g, " · ");
    await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await p.waitForURL(/\/app\/deals/, { timeout: 120_000 });
    await p.getByTestId("deal").first().waitFor({ timeout: 60_000 });
    await p.waitForTimeout(3000);
    const cancel = await p.getByRole("button", { name: "Cancel and get my money back" }).count();
    return cancel === 0 ? { note: terms.match(/[^·]*cancel[^·]*/i)?.[0]?.trim() ?? terms.slice(0, 200) } : { ok: false, note: `${cancel} cancel buttons shown` };
  });
  save();
  await f.ctx.close();
  const c = await creatorPage("dark");
  await step(c, L, "the creator sees the booking, held, with the time they can collect from", async () => {
    await c.page.goto(`${BASE}/app/deals`);
    await c.page.getByTestId("deal").first().waitFor({ timeout: 60_000 });
    const t = (await c.page.locator("main").innerText()).replace(/\n+/g, " · ");
    return /You can collect from/.test(t) ? { note: t.slice(0, 300) } : { ok: false, note: t.slice(0, 300) };
  });
  await matrix(c, L, "/app/deals", "booking-seller");
  await c.ctx.close();
}

if (stage === "ask") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const p = f.page;
  await step(f, L, "the fan cannot pay without writing a question", async () => {
    await p.goto(`${BASE}/${handle}/ask/${st.ask}`);
    await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    const t = await p.locator("p[role=alert]").innerText({ timeout: 10_000 });
    return /Write your message first/.test(t) ? { note: t } : { ok: false, note: t };
  });
  await step(f, L, "the fan asks and pays; it waits in escrow with a day to answer", async () => {
    const e0 = await escrowHeld();
    await p.getByLabel("Your question").fill("QA-QUESTION What pen do you use for whiskers?");
    await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await p.waitForURL(/\/app\/deals/, { timeout: 120_000 });
    await p.getByText(/Waiting for an answer/).first().waitFor({ timeout: 60_000 });
    const held = (await escrowHeld()) - e0;
    st.heldAsk = held.toString();
    return held > 0n ? { note: `escrow +${qie(held)} QIE | ${await p.getByText(/Waiting for an answer/).first().innerText()}` } : { ok: false, note: "escrow unchanged" };
  });
  save();
  await f.ctx.close();
  const c = await creatorPage();
  await step(c, L, "the creator reads the question and answers it", async () => {
    await c.page.goto(`${BASE}/app/deals`);
    await c.page.getByText("QA-QUESTION What pen do you use for whiskers?").waitFor({ timeout: 60_000 });
    await c.page.getByLabel("Your answer").first().fill("QA-ANSWER A 0.1 fineliner, three quick strokes each side.");
    await c.page.getByRole("button", { name: "Send answer" }).first().click();
    await c.page.getByText("Sent. You are paid when they open it.").waitFor({ timeout: 30_000 });
    return { note: "sent" };
  });
  await c.ctx.close();
  const g = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(g);
  await step(g, L, "the fan cannot read the answer before releasing, even through the API", async () => {
    await g.page.goto(`${BASE}/app/deals`);
    await g.page.getByText("Your answer is ready. Release the payment to read it.").waitFor({ timeout: 60_000 });
    const api = await g.page.evaluate(async () => JSON.stringify(await (await fetch("/api/deals")).json()));
    return !api.includes("QA-ANSWER") && (await g.page.getByText("QA-ANSWER").count()) === 0 ? { note: "hidden on screen and in the API" } : { ok: false, note: "answer leaked before release" };
  });
  await step(g, L, "the fan releases: the creator is paid and the answer opens", async () => {
    const c0 = await bal(creator);
    await g.page.getByRole("button", { name: /Release \$0\.50 and read it/ }).click();
    await g.page.getByTestId("answer").getByText(/QA-ANSWER/).waitFor({ timeout: 120_000 });
    const paid = (await bal(creator)) - c0;
    return paid > 0n ? { note: `creator +${qie(paid)} QIE of ${qie(BigInt(st.heldAsk))} held (1% fee)` } : { ok: false, note: "creator not paid" };
  });
  await matrix(g, L, "/app/deals", "question-answered");
  await g.ctx.close();
}

if (stage === "hire") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  const fw = await f.page.goto(`${BASE}/`).then(() => f.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet));
  await step(f, L, "the fan describes the piece and pays both steps up front; each waits in escrow", async () => {
    await f.page.goto(`${BASE}/${handle}/hire/${st.hire}`);
    await f.page.getByLabel("What would you like made?").fill("QA-BRIEF a sleepy orange cat, square");
    const e0 = await escrowHeld();
    await f.page.getByRole("button", { name: "Smile to pay $1.00" }).click();
    await f.page.waitForURL(/\/app\/deals/, { timeout: 120_000 });
    await f.page.getByTestId("deal").filter({ hasText: "step 2 of 2" }).first().waitFor({ timeout: 60_000 });
    const held = (await escrowHeld()) - e0;
    st.heldHire = held.toString(); save();
    return held > 0n ? { note: `escrow +${qie(held)} QIE in two deals` } : { ok: false, note: "escrow unchanged" };
  });
  await f.ctx.close();
  const c = await creatorPage();
  await step(c, L, "the creator reads the brief and delivers step 1", async () => {
    await c.page.goto(`${BASE}/app/deals`);
    const s1 = c.page.getByTestId("deal").filter({ hasText: "step 1 of 2" }).filter({ hasText: "QA-BRIEF" }).first();
    await s1.waitFor({ timeout: 60_000 });
    await s1.getByLabel("Your answer").fill("QA-STEP1 the sketch: a round cat, eyes closed");
    await s1.getByRole("button", { name: "Send answer" }).click();
    await c.page.getByText("Sent. You are paid when they open it.").first().waitFor({ timeout: 30_000 });
    return { note: "delivered" };
  });
  await c.ctx.close();
  const g = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(g);
  await step(g, L, "the fan releases step 1 and reads it; step 2 stays held", async () => {
    await g.page.goto(`${BASE}/app/deals`);
    const m1 = g.page.getByTestId("deal").filter({ hasText: "step 1 of 2" }).filter({ hasText: /Release \$0\.50/ }).first();
    const c0 = await bal(creator);
    await m1.getByRole("button", { name: /Release \$0\.50 and read it/ }).click();
    await g.page.getByTestId("answer").getByText(/QA-STEP1/).first().waitFor({ timeout: 120_000 });
    const paid = (await bal(creator)) - c0;
    return paid > 0n ? { note: `creator +${qie(paid)} QIE for step 1` } : { ok: false, note: "creator not paid" };
  });
  await g.ctx.close();
  const c2 = await creatorPage();
  await step(c2, L, "the creator cannot do step 2 and refunds it; it goes back to the fan whole", async () => {
    const f0 = await bal(fw);
    await c2.page.goto(`${BASE}/app/deals`);
    const s2 = c2.page.getByTestId("deal").filter({ hasText: "step 2 of 2" }).filter({ hasText: "QA-BRIEF" }).first();
    await s2.getByRole("button", { name: "Decline and refund" }).click();
    await s2.getByText(/refunded/).waitFor({ timeout: 120_000 });
    const back = (await bal(fw)) - f0;
    return back * 2n === BigInt(st.heldHire) ? { note: `fan +${qie(back)} QIE, exactly step 2` } : { ok: false, note: `back ${back}, held ${st.heldHire}` };
  });
  await matrix(c2, L, "/app/deals", "commission-seller");
  await c2.ctx.close();
}

if (stage === "collect") {
  const c = await creatorPage();
  await step(c, L, "an hour after the session the booking money reaches the creator", async () => {
    const c0 = await bal(creator);
    await c.page.goto(`${BASE}/app/deals`);
    const btn = c.page.getByRole("button", { name: /^Collect/ }).first();
    if (await btn.isVisible().catch(() => false)) await btn.click();
    let paid = 0n;
    for (let i = 0; i < 30 && paid === 0n; i++) { await c.page.waitForTimeout(10_000); paid = (await bal(c.wallet ?? creator)) - c0; }
    return paid > 0n ? { note: `creator +${qie(paid)} QIE` } : { ok: false, note: (await c.page.locator("main").innerText()).slice(0, 300) };
  });
  await c.ctx.close();
}

if (stage === "decline") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  let held;
  await step(f, L, "the fan asks something the creator will not answer, and pays", async () => {
    await f.page.goto(`${BASE}/${handle}/ask/${st.ask}`);
    const e0 = await escrowHeld();
    await f.page.getByLabel("Your question").fill("QA-DECLINE Will you do my homework?");
    await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await f.page.waitForURL(/\/app\/deals/, { timeout: 120_000 });
    await f.page.getByText(/Waiting for an answer/).first().waitFor({ timeout: 60_000 });
    held = (await escrowHeld()) - e0;
    return held > 0n ? { note: `escrow +${qie(held)} QIE` } : { ok: false, note: "not held" };
  });
  const w = await f.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  await f.ctx.close();
  const c = await creatorPage();
  await step(c, L, "the creator declines; the whole amount goes back to the fan", async () => {
    const f0 = await bal(w);
    await c.page.goto(`${BASE}/app/deals`);
    const deal = c.page.getByTestId("deal").filter({ hasText: "QA-DECLINE" });
    await deal.getByRole("button", { name: "Decline and refund" }).click();
    await deal.getByText(/refunded/i).waitFor({ timeout: 120_000 });
    const back = (await bal(w)) - f0;
    return back === held ? { note: `fan +${qie(back)} QIE, exactly what was held` } : { ok: false, note: `fan +${back}, held ${held}` };
  });
  await c.ctx.close();
}

if (stage === "hire2") {
  const f = await person(FAN, { size: "desktop", theme: "dark" });
  await passkey(f);
  await f.page.goto(`${BASE}/`);
  const fw = await f.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  await f.ctx.close();
  const c2 = await creatorPage();
  await step(c2, L, "the creator cannot do step 2 and refunds it; it goes back to the fan whole", async () => {
    const f0 = await bal(fw);
    await c2.page.goto(`${BASE}/app/deals`);
    const s2 = c2.page.getByTestId("deal").filter({ hasText: "step 2 of 2" }).filter({ hasText: "held in escrow" }).first();
    await s2.getByRole("button", { name: "Decline and refund" }).click();
    await c2.page.getByTestId("deal").filter({ hasText: "step 2 of 2" }).first().getByText(/refunded/).waitFor({ timeout: 120_000 });
    const back = (await bal(fw)) - f0;
    return back * 2n === BigInt(st.heldHire) ? { note: `fan +${qie(back)} QIE, exactly step 2` } : { ok: false, note: `back ${back}, held ${st.heldHire}` };
  });
  await matrix(c2, L, "/app/deals", "commission-seller");
  await c2.ctx.close();
}
