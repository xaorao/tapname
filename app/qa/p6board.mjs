// P6 on the live site, the board: closed to people below the level the owner chose, open to a supporter who has
// given $1 (two real $0.50 payments in P4), posting, replying, pinning by the owner only, and removing.
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";

const L = "P6";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const board = `${BASE}/${handle}/board/brlso9jfeh`;
const tag = Date.now().toString(36).slice(-4);

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
await step(c, L, "the creator opens the board to supporters who have given $1 or more", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^Our board/ }).first().click();
  await c.page.getByLabel("Who can read and write here").selectOption({ label: "Supporters: Friend and above ($1 given)" });
  await c.page.waitForTimeout(3000);
  return { note: await c.page.getByTestId("save-status").innerText() };
});
await step(c, L, "the creator writes the first message", async () => {
  await c.page.goto(board);
  await c.page.getByLabel("Write to the board").fill(`OWNER-${tag} welcome to the cat board`);
  await c.page.getByRole("button", { name: "Post", exact: true }).click();
  await c.page.getByTestId("thread").getByText(`OWNER-${tag}`).waitFor({ timeout: 30_000 });
  return { note: "posted" };
});

const s = await person("p6guestA", { size: "desktop", theme: "dark" });
await passkey(s);
await step(s, L, "someone who has not given $1 finds it closed, and nothing leaks through the API", async () => {
  await s.page.goto(board);
  const t = await s.page.getByTestId("board-locked").innerText({ timeout: 30_000 });
  const api = await s.page.evaluate(async (h) => {
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await fetch(`/api/board?owner=${owner}&block=brlso9jfeh`)).text();
  }, handle);
  return /Friend/.test(t) && !api.includes(`OWNER-${tag}`) && (await s.page.getByText(`OWNER-${tag}`).count()) === 0 ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: `${t} | api ${api.slice(0, 120)}` };
});
await matrix(s, L, `/${handle}/board/brlso9jfeh`, "board-locked");
await s.ctx.close();

const f = await person("p4fan1", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, L, "a supporter who has given $1 reads the board and posts", async () => {
  await f.page.goto(board);
  await f.page.getByTestId("thread").getByText(`OWNER-${tag}`).waitFor({ timeout: 30_000 });
  await f.page.getByLabel("Write to the board").fill(`FAN-${tag} hello from a regular`);
  await f.page.getByRole("button", { name: "Post", exact: true }).click();
  await f.page.getByTestId("thread").first().getByText(`FAN-${tag}`).waitFor({ timeout: 30_000 });
  return { note: "read and posted" };
});
await step(f, L, "the supporter replies to the creator's message, and cannot pin", async () => {
  const owner = f.page.getByTestId("thread").filter({ hasText: `OWNER-${tag}` });
  await owner.getByRole("button", { name: "Reply" }).click();
  await f.page.getByLabel("Write a reply").fill(`REPLY-${tag} thank you`);
  await f.page.getByRole("button", { name: "Send reply" }).click();
  await f.page.getByTestId("reply").getByText(`REPLY-${tag}`).waitFor({ timeout: 30_000 });
  const pins = await f.page.getByRole("button", { name: "Pin" }).count();
  return pins === 0 ? { note: "reply shown; no Pin button for a supporter" } : { ok: false, note: `${pins} pin buttons` };
});
await matrix(f, L, `/${handle}/board/brlso9jfeh`, "board-open");

await step(c, L, "the creator pins their message to the top", async () => {
  await c.page.goto(board);
  const owner = c.page.getByTestId("thread").filter({ hasText: `OWNER-${tag}` });
  await owner.getByRole("button", { name: "Pin" }).click();
  await c.page.getByTestId("thread").first().getByText(/pinned/).waitFor({ timeout: 30_000 });
  return { note: (await c.page.getByTestId("thread").first().innerText()).replace(/\n+/g, " · ").slice(0, 200) };
});
await step(f, L, "the supporter removes their own reply", async () => {
  await f.page.goto(board);
  await f.page.getByRole("button", { name: "Remove the reply by you" }).first().click();
  await f.page.getByTestId("reply").filter({ hasText: `REPLY-${tag}` }).waitFor({ state: "detached", timeout: 30_000 });
  return { note: "gone" };
});
await step(c, L, "the creator removes the supporter's message", async () => {
  await c.page.goto(board);
  const fan = c.page.getByTestId("thread").filter({ hasText: `FAN-${tag}` });
  await fan.getByRole("button", { name: /^Remove the message by/ }).click();
  await fan.waitFor({ state: "detached", timeout: 30_000 });
  return { note: "gone for everyone" };
});
await f.ctx.close();
await c.ctx.close();
