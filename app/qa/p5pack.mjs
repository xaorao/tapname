// P5 on the live site, a package of sessions: the creator sells 2 sessions for $0.50; a fan buys it (paid straight to
// the creator, not held), books a time with one session, the time is gone for a stranger, and the fan gives it back.
import { readFileSync } from "node:fs";
import { BASE, EV, bal, matrix, passkey, person, qie, step } from "./lib.mjs";

const L = "P5";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const st = JSON.parse(readFileSync(`${EV}/notes/p5-held.json`, "utf8"));
const book = `${BASE}/${handle}/book/${st.booking}`;

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
await step(c, L, "the creator offers a package: 2 sessions for $0.50", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^Book a session with me/ }).first().click();
  await c.page.getByLabel("Sessions in a package").fill("2");
  const pr = c.page.getByLabel("Package price in dollars"); await pr.fill("0.50"); await pr.blur();
  await c.page.waitForTimeout(3000);
  return { note: await c.page.getByTestId("save-status").innerText() };
});
await c.ctx.close();

const f = await person(process.env.QA_FAN || "p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, L, "a fan buys the package; it goes straight to the creator", async () => {
  await f.page.goto(book);
  const offer = await f.page.getByTestId("pack").innerText({ timeout: 30_000 });
  const c0 = await bal(creator);
  await f.page.getByRole("link", { name: "Buy the package" }).click();
  await f.page.getByRole("button", { name: "Smile to pay $0.50" }).click();
  await f.page.getByRole("heading", { name: "Paid! Yay!" }).waitFor({ timeout: 120_000 });
  const got = (await bal(creator)) - c0;
  return got > 0n ? { note: `"${offer.replace(/\n+/g, " · ")}" | creator +${qie(got)} QIE` } : { ok: false, note: "creator not paid" };
});
let picked;
await step(f, L, "the fan books a time with one session", async () => {
  await f.page.getByRole("link", { name: "Book your sessions" }).click();
  await f.page.getByTestId("pack-left").getByText("2 of 2 sessions left").waitFor({ timeout: 60_000 });
  picked = (await f.page.getByTestId("pack-slot").first().innerText()).trim();
  await f.page.getByTestId("pack-slot").first().click();
  await f.page.getByTestId("pack-left").getByText("1 of 2 sessions left").waitFor({ timeout: 60_000 });
  return { note: `booked ${picked}` };
});
await matrix(f, L, `/${handle}/book/${st.booking}`, "pack-booked");
const s = await person("p5stranger", { size: "desktop", theme: "light" });
await step(s, L, "that time is no longer offered to anyone else", async () => {
  await s.page.goto(book);
  await s.page.waitForLoadState("networkidle");
  const times = await s.page.getByTestId("slot").allInnerTexts();
  return !times.some((t) => t.trim() === picked) ? { note: `open now: ${times.join(" | ")}` } : { ok: false, note: `still offered: ${times.join(" | ")}` };
});
await step(f, L, "the fan gives the session back and the time opens again", async () => {
  await f.page.goto(book);
  await f.page.getByRole("button", { name: "Give it back" }).first().click();
  await f.page.getByTestId("pack-left").getByText("2 of 2 sessions left").waitFor({ timeout: 60_000 });
  await s.page.goto(book);
  await s.page.waitForLoadState("networkidle");
  const times = await s.page.getByTestId("slot").allInnerTexts();
  return times.some((t) => t.trim() === picked) ? { note: `${picked} open again` } : { ok: false, note: times.join(" | ") };
});
await s.ctx.close();
await f.ctx.close();
