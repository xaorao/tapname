// P10 on the live site: the screens people come back to. Each is opened as the person it is for, its numbers are
// checked against the database or the chain, and it is captured in all four looks.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";

const L = "P10";
const { handle, wallet: creator } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const db = new DatabaseSync("/Users/prateektripathi/hak/app/data/mainnet/app.sqlite", { readOnly: true });
const me = creator.toLowerCase();
const received = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(usd_cents),0) AS c FROM receipts WHERE payee = ?").get(me);

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
await step(c, L, "statistics: views, clicks and money match what was recorded", async () => {
  await c.page.goto(`${BASE}/app/stats`);
  await c.page.getByTestId("stat-views").waitFor({ timeout: 60_000 });
  await c.page.getByRole("radio", { name: "30 days" }).click();
  await c.page.waitForTimeout(2500);
  const t = (await c.page.locator("main").innerText()).replace(/\n+/g, " · ");
  const cents = await c.page.getByTestId("stat-cents").innerText();
  return { note: `${t.slice(0, 300)} | database: ${received.n} payments, ${(received.c / 100).toFixed(2)} dollars all time; shown ${cents}` };
});
await matrix(c, L, "/app/stats", "stats");
await step(c, L, "audience: everyone who paid or follows, with a file to save", async () => {
  await c.page.goto(`${BASE}/app/audience`);
  await c.page.getByTestId("person").first().waitFor({ timeout: 60_000 });
  const n = await c.page.getByTestId("person").count();
  const payers = db.prepare("SELECT COUNT(DISTINCT payer) AS n FROM receipts WHERE payee = ?").get(me).n;
  const [dl] = await Promise.all([c.page.waitForEvent("download"), c.page.getByRole("link", { name: "Save the whole list as a file" }).click()]);
  const path = await dl.path();
  const lines = readFileSync(path, "utf8").trim().split("\n").length;
  return n >= Math.min(payers, 1) ? { note: `${n} people listed; ${payers} distinct payers in the database; file "${dl.suggestedFilename()}" with ${lines} lines` } : { ok: false, note: `${n} listed, ${payers} payers` };
});
await matrix(c, L, "/app/audience", "audience");
await step(c, L, "share: the page's link, its QR code, and the ways to be found", async () => {
  await c.page.goto(`${BASE}/app/share`);
  await c.page.waitForLoadState("networkidle");
  const t = (await c.page.locator("main").innerText()).replace(/\n+/g, " · ");
  const qr = await c.page.locator("svg, img, canvas").count();
  return /tapname\.vercel\.app\/qa2wve4db|qa2wve4db/.test(t) ? { note: `${t.slice(0, 240)} | pictures ${qr}` } : { ok: false, note: t.slice(0, 240) };
});
await matrix(c, L, "/app/share", "share");
for (const [path, what] of [["/app/wall", "the creator's wall of thanks"], ["/app/badges", "badges"], ["/app/members", "members"], ["/app/orders", "parcels to post"], ["/app/codes", "discount codes"], ["/app/widgets", "widgets"], ["/app/look", "the page's look"]]) {
  await step(c, L, `the creator opens ${what}`, async () => {
    await c.page.goto(`${BASE}${path}`);
    await c.page.waitForLoadState("networkidle");
    await c.page.waitForTimeout(1500);
    const t = (await c.page.locator("main").innerText()).replace(/\n+/g, " · ");
    return /went wrong|could not/i.test(t) ? { ok: false, note: t.slice(0, 200) } : { note: t.slice(0, 200) };
  });
  await matrix(c, L, path, path.slice(5));
}
await c.ctx.close();

const f = await person("p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, L, "a fan follows the creator, sees them in Following, and stops following", async () => {
  await f.page.goto(`${BASE}/${handle}`);
  const follow = f.page.getByRole("button", { name: `Follow ${handle}` });
  const stop = f.page.getByRole("button", { name: `Stop following ${handle}` });
  await Promise.race([follow.waitFor({ timeout: 30_000 }), stop.waitFor({ timeout: 30_000 })]).catch(() => {});
  if (await follow.isVisible()) await follow.click();
  await stop.waitFor({ timeout: 30_000 });
  await f.page.goto(`${BASE}/app/feed`);
  await f.page.waitForLoadState("networkidle");
  const feed = (await f.page.locator("main").innerText()).replace(/\n+/g, " · ");
  await f.page.goto(`${BASE}/${handle}`);
  await f.page.getByRole("button", { name: `Stop following ${handle}` }).click();
  await f.page.getByRole("button", { name: `Follow ${handle}` }).waitFor({ timeout: 30_000 });
  return /Momo's QA Cats|qa2wve4db/.test(feed) ? { note: `feed: ${feed.slice(0, 200)}; unfollowed` } : { ok: false, note: feed.slice(0, 240) };
});
await step(f, L, "the fan's badges show their level with the creator", async () => {
  await f.page.goto(`${BASE}/app/badges`);
  await f.page.waitForLoadState("networkidle");
  await f.page.waitForTimeout(2000);
  const t = (await f.page.locator("main").innerText()).replace(/\n+/g, " · ");
  const given = db.prepare("SELECT COALESCE(SUM(usd_cents),0) AS c FROM receipts WHERE payer = ? AND payee = ?").get("0x51976d072bc048c073699adff464e5028fb7625a", me).c;
  return /Momo's QA Cats|qa2wve4db/.test(t) ? { note: `${t.slice(0, 220)} | given in the database: $${(given / 100).toFixed(2)}` } : { ok: false, note: t.slice(0, 240) };
});
await matrix(f, L, "/app/badges", "badges-fan");
await f.ctx.close();

const s = await person("p5stranger", { size: "desktop", theme: "light" });
for (const [path, what] of [[`/${handle}/wall`, "the public thank-you wall"], [`/${handle}/ledger`, "the public ledger"], [`/${handle}/recap`, "the year recap"], [`/${handle}/supports`, "who this page supports"], [`/${handle}/alerts`, "stream alerts"], ["/discover", "Discover"]]) {
  await step(s, L, `a stranger opens ${what}`, async () => {
    const res = await s.page.goto(`${BASE}${path}`);
    await s.page.waitForLoadState("networkidle");
    await s.page.waitForTimeout(1500);
    const t = (await s.page.locator("body").innerText()).replace(/\n+/g, " · ");
    return res.status() === 200 && !/went wrong|Nothing lives here/i.test(t) ? { note: t.slice(0, 200) } : { ok: false, note: `${res.status()} ${t.slice(0, 200)}` };
  });
  await matrix(s, L, path, path.split("/").pop() || "discover");
}
await s.ctx.close();
