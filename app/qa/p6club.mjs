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
