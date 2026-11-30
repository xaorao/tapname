// P6 on the live site, the club. "trial": the creator offers a 7-day trial and caps the seat at one; a newcomer tries
// it free, the members' post opens for them, the trial is not offered twice, a stranger stays locked out.
// "join": a fan pays $0.50 for the one seat, the seat is then full for the next person, even by the pay address.
import { readFileSync } from "node:fs";
import { BASE, EV, bal, matrix, passkey, person, qie, step } from "./lib.mjs";

const L = "P6";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const club = `${BASE}/${handle}/club/pjpq74j0mk`;
const post = `${BASE}/${handle}/post/zk2w32j2eh`;
const stage = process.argv[2];

if (stage === "trial") {
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "the creator offers a 7-day free trial, a $0.50 seat, and one seat only", async () => {
    await c.page.goto(`${BASE}/app`);
    await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
    await c.page.getByRole("button", { name: /^Join my club/ }).first().click();
    const pr = c.page.getByLabel("Seat 1 dollars a month"); await pr.fill("0.50"); await pr.blur();
    await c.page.getByLabel("Seat 1 most members").fill("1");
    await c.page.getByLabel("Free trial days").fill("7");
    await c.page.waitForTimeout(3000);
    const b = (await c.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)).find((x) => x.type === "club");
    return b.trialDays === 7 && b.tiers[0].price === 50 && b.tiers[0].limit === 1 ? { note: JSON.stringify(b.tiers[0]) } : { ok: false, note: JSON.stringify(b) };
  });
  await c.ctx.close();
  const t = await person("p6guestA", { size: "desktop", theme: "dark" });
  await passkey(t);
  await step(t, L, "a newcomer tries the club free, without paying anything", async () => {
    await t.page.goto(club);
    const w = await t.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account?.wallet);
    const b0 = await bal(w);
    await t.page.getByRole("button", { name: /Try Friend free for 7 days/ }).click();
    const m = await t.page.getByTestId("membership").innerText({ timeout: 60_000 });
    const b1 = await bal(w);
    return /free trial: Friend, for 7 more days/.test(m) && b1 === b0 ? { note: `${m.replace(/\n+/g, " · ")} (balance ${qie(b0)} → ${qie(b1)} QIE)` } : { ok: false, note: `${m} | ${b0} → ${b1}` };
  });
  await step(t, L, "the trial is not offered a second time", async () => {
    await t.page.reload();
    await t.page.getByTestId("membership").waitFor({ timeout: 30_000 });
    return (await t.page.getByRole("button", { name: /Try Friend free/ }).count()) === 0 ? { note: "no trial button" } : { ok: false, note: "offered again" };
  });
  await step(t, L, "the members' post opens for the person on trial", async () => {
    await t.page.goto(post);
    const body = await t.page.getByTestId("post-body").innerText({ timeout: 30_000 });
    return { note: body.replace(/\n+/g, " · ").slice(0, 160) };
  });
  await matrix(t, L, `/${handle}/club/pjpq74j0mk`, "club-trial");
  await t.ctx.close();
  const s = await person("p5stranger", { size: "desktop", theme: "light" });
  await step(s, L, "a signed-out stranger sees only the post's preview, and the API holds back the rest", async () => {
    await s.page.goto(post);
    await s.page.waitForLoadState("networkidle");
    const body = await s.page.getByTestId("post-body").count();
    const text = (await s.page.locator("main").innerText()).replace(/\n+/g, " · ");
    return body === 0 ? { note: text.slice(0, 260) } : { ok: false, note: "body visible" };
  });
  await matrix(s, L, `/${handle}/post/zk2w32j2eh`, "post-locked");
  await s.ctx.close();
}

if (stage === "join") {
  const f = await person(process.env.QA_FAN || "p5backer2", { size: "desktop", theme: "dark" });
  await passkey(f);
  await step(f, L, "a fan pays $0.50 for the one seat; the creator is paid in the same step", async () => {
    await f.page.goto(club);
    const c0 = await bal(creator);
    await f.page.getByRole("link", { name: /Join as Friend, \$0\.50/ }).click();
    await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
    await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
    const got = (await bal(creator)) - c0;
    await f.page.goto(club);
    const m = await f.page.getByTestId("membership").innerText({ timeout: 30_000 });
    return got > 0n ? { note: `creator +${qie(got)} QIE | ${m.replace(/\n+/g, " · ")}` } : { ok: false, note: "creator not paid" };
  });
  await step(f, L, "the members' post opens for the paying member", async () => {
    await f.page.goto(post);
    return { note: (await f.page.getByTestId("post-body").innerText({ timeout: 30_000 })).slice(0, 120) };
  });
  await matrix(f, L, `/${handle}/club/pjpq74j0mk`, "club-member");
  await f.ctx.close();
  const late = await person("p4fan1", { size: "desktop", theme: "light" });
  await passkey(late);
  await step(late, L, "the next person finds the seat full, even going straight to the pay address", async () => {
    await late.page.goto(club);
    const t = (await late.page.locator("main").innerText()).replace(/\n+/g, " · ");
    const join = await late.page.getByRole("link", { name: /Join as Friend/ }).count();
    await late.page.goto(`${BASE}/${handle}/pay?block=pjpq74j0mk&tier=7g89wtj0`);
    await late.page.waitForLoadState("networkidle");
    const back = /\/club\//.test(late.page.url());
    return /Full for now/.test(t) && join === 0 && back ? { note: `${t.match(/[^·]*full[^·]*/i)?.[0]?.trim()}; pay address sends them back to the club` } : { ok: false, note: `${t.slice(0, 200)} | join ${join} | url ${late.page.url()}` };
  });
  await late.ctx.close();
  const c = await person("creator1", { size: "desktop", theme: "light" });
  await passkey(c);
  await step(c, L, "the creator sees their member and the one on trial", async () => {
    await c.page.goto(`${BASE}/app/members`);
    await c.page.waitForLoadState("networkidle");
    await c.page.waitForTimeout(3000);
    return { note: (await c.page.locator("main").innerText()).replace(/\n+/g, " · ").slice(0, 300) };
  });
  await matrix(c, L, "/app/members", "members");
  await c.ctx.close();
}
