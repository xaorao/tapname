// P6 on the live site, a paid event: the creator sets a $0.50 ticket and one place; a fan buys it and is paid for in
// the same step; the ticket opens for them; the next visitor finds it sold out; the creator lets them in at the door.
import { readFileSync } from "node:fs";
import { BASE, EV, bal, matrix, passkey, person, qie, step } from "./lib.mjs";

const L = "P6";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const id = "wlmth1j86i";
const url = `${BASE}/${handle}/e/${id}`;

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
const setEvent = async (price, most) => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^My event/ }).first().click();
  const pr = c.page.getByLabel("Ticket price in dollars"); await pr.fill(price); await pr.blur();
  await c.page.getByLabel("Most guests").fill(most); await c.page.getByLabel("Most guests").blur();
  await c.page.waitForTimeout(3000);
  return c.page.getByTestId("save-status").innerText();
};
await step(c, L, "the creator sells tickets at $0.50, one place only", async () => ({ note: await setEvent("0.50", "1") }));

const f = await person(process.env.QA_FAN || "p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
let code;
await step(f, L, "a fan buys the ticket; the creator is paid in the same step and the ticket opens", async () => {
  await f.page.goto(url);
  const c0 = await bal(creator);
  await f.page.getByRole("link", { name: "Get a ticket for $0.50" }).click();
  await f.page.getByRole("heading", { name: "Ticket: My event" }).waitFor({ timeout: 30_000 });
  await f.page.getByRole("button", { name: /Smile to pay \$0\.50/ }).click();
  await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
  const got = (await bal(creator)) - c0;
  await f.page.getByRole("link", { name: "See your ticket" }).click();
  await f.page.getByTestId("ticket").getByText("You are going!").waitFor({ timeout: 60_000 });
  code = await f.page.evaluate(async ([h, b]) => {
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await (await fetch(`/api/events?owner=${owner}&block=${b}`)).json()).ticket;
  }, [handle, id]);
  return got > 0n && code ? { note: `creator +${qie(got)} QIE; ticket shown` } : { ok: false, note: `creator +${got}; code ${code}` };
});
await matrix(f, L, `/${handle}/e/${id}`, "paid-ticket");
await f.ctx.close();

const s = await person("p5stranger", { size: "desktop", theme: "light" });
await step(s, L, "the next visitor finds it sold out, even by the ticket's pay address", async () => {
  await s.page.goto(url);
  await s.page.waitForLoadState("networkidle");
  const t = (await s.page.locator("main").innerText()).replace(/\n+/g, " · ");
  const buy = await s.page.getByRole("link", { name: /Get a ticket/ }).count();
  await s.page.goto(`${BASE}/${handle}/pay?block=${id}`);
  await s.page.waitForLoadState("networkidle");
  return /full/i.test(t) && buy === 0 && /\/e\//.test(s.page.url()) ? { note: `${t.match(/[^·]*full[^·]*/i)?.[0]?.trim()}; the pay address sends them back to the event` } : { ok: false, note: `${t.slice(0, 200)} | buy ${buy} | ${s.page.url()}` };
});
await s.ctx.close();

await step(c, L, "the creator lets the paying guest in at the door", async () => {
  await c.page.goto(`${BASE}/app/checkin`);
  await c.page.getByLabel("Ticket or reward code").fill(code);
  await c.page.getByRole("button", { name: "Check this code" }).click();
  const t = await c.page.getByTestId("checkin-result").innerText({ timeout: 30_000 });
  return /Let them in/.test(t) ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: t };
});
await step(c, L, "the creator makes the event free again with no limit", async () => ({ note: await setEvent("0", "0") }));
await c.ctx.close();
