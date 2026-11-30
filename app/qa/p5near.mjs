// P5 on the live site: a booking made after its free-cancel time has passed. The creator lets people cancel until
// 2 hours before and offers a time 75 minutes away; a fan books it and is not offered a cancel, and the screen says
// so before they pay. The creator collects an hour after the session ("collect" stage of p5held).
import { readFileSync, writeFileSync } from "node:fs";
import { BASE, D, EV, bal, matrix, passkey, person, pub, qie, step } from "./lib.mjs";

const L = "P5";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const file = `${EV}/notes/p5-held.json`;
const st = JSON.parse(readFileSync(file, "utf8"));
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const near = new Date(Date.now() + 75 * 60_000); near.setSeconds(0, 0);
await step(c, L, "the creator lets people cancel until 2 hours before, and offers a time 75 minutes away", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^Book a session with me/ }).first().click();
  await c.page.getByLabel("Cancel hours").fill("2");
  await c.page.getByLabel("A time you offer").fill(local(near));
  await c.page.getByRole("button", { name: "Add time" }).click();
  await c.page.waitForTimeout(3000);
  const b = (await c.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)).find((x) => x.type === "booking");
  st.near = b.slots.find((s) => Date.parse(s) === near.getTime());
  writeFileSync(file, JSON.stringify(st, null, 1));
  return b.cancelHours === 2 && st.near ? { note: `time ${st.near}` } : { ok: false, note: JSON.stringify(b) };
});
await c.ctx.close();

const f = await person(process.env.QA_FAN || "p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
const p = f.page;
await step(f, L, "before paying, the fan is told this time is too close to cancel", async () => {
  await p.goto(`${BASE}/${handle}/book/${st.booking}?slot=${encodeURIComponent(st.near)}`);
  await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).waitFor({ timeout: 30_000 });
  const t = (await p.locator("main").innerText()).replace(/\n+/g, " · ");
  return /too close to the start to cancel/.test(t) ? { note: t.match(/[^·]*too close[^·]*/)[0].trim() } : { ok: false, note: t.slice(0, 300) };
});
await step(f, L, "the fan pays; it is held, and no cancel is offered afterwards", async () => {
  const w = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const e0 = await pub.getBalance({ address: D.escrow }), c0 = await bal(creator);
  await p.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
  await p.waitForURL(/\/app\/deals/, { timeout: 120_000 });
  await p.getByTestId("deal").first().waitFor({ timeout: 60_000 });
  await p.waitForTimeout(3000);
  const held = (await pub.getBalance({ address: D.escrow })) - e0;
  const cancel = await p.getByRole("button", { name: "Cancel and get my money back" }).count();
  st.nearHeld = held.toString(); writeFileSync(file, JSON.stringify(st, null, 1));
  return held > 0n && cancel === 0 && (await bal(creator)) === c0 ? { note: `escrow +${qie(held)} QIE; no cancel button; creator unchanged (fan ${w.slice(0, 8)})` } : { ok: false, note: `held ${held}; cancel buttons ${cancel}` };
});
await matrix(f, L, "/app/deals", "booking-no-cancel");
await f.ctx.close();
