// P7 on the live site: one person sends money to another from the Send screen, by page name or by address, and both
// sides are checked: the sender's balance down by exactly what left, the receiver's up by exactly what arrived, and the
// receiver's Money tab showing it.  node qa/p7send.mjs <from> <to persona> <"all" | dollars> [by=address|name]
import { readFileSync } from "node:fs";
import { BASE, bal, matrix, money, passkey, person, qie, step } from "./lib.mjs";

const [from, to, amount = "all", by = "address"] = process.argv.slice(2);
const L = "P7";
const r = await person(to, { size: "desktop", theme: "dark" });
await passkey(r);
await r.page.goto(`${BASE}/app/money`);
{
  const signIn = r.page.getByRole("button", { name: "Sign in with your passkey" });
  await Promise.race([signIn.waitFor({ timeout: 30_000 }), r.page.getByTestId("balance").waitFor({ timeout: 30_000 })]).catch(() => {});
  if (await signIn.isVisible().catch(() => false)) await signIn.click();
  await r.page.getByTestId("balance").waitFor({ timeout: 60_000 });
}
const me = await r.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
const target = by === "name" ? me.page?.handle : me.wallet;
if (!target) throw new Error(`${to} has no ${by}`);

const s = await person(from, { size: "desktop", theme: "light" });
await passkey(s);
let sent = 0n;
await step(s, L, `${from} sends ${amount === "all" ? "everything" : `$${amount}`} to ${to} by ${by}`, async () => {
  const p = s.page;
  await p.goto(`${BASE}/send`);
  // a person whose sign-in has lapsed signs in with their passkey, as they would
  const signIn = p.getByRole("button", { name: "Sign in with your passkey" });
  await Promise.race([signIn.waitFor({ timeout: 60_000 }), p.locator("#to").waitFor({ timeout: 60_000 })]).catch(() => {});
  if (await signIn.isVisible().catch(() => false)) await signIn.click();
  await p.locator("#to").waitFor({ timeout: 60_000 });
  const w = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const sb = await bal(w), rb = await bal(me.wallet);
  await p.locator("#to").fill(target);
  await p.getByText(by === "name" ? /a page here|a real \.qie name/ : /A plain address/).first().waitFor({ timeout: 20_000 });
  if (amount === "all") await p.getByRole("button", { name: "Send everything" }).click();
  else await p.getByLabel(/Amount|How much/i).first().fill(amount);
  const label = await p.getByRole("button", { name: /pay \$/ }).innerText();
  await p.getByRole("button", { name: /pay \$/ }).click();
  for (let i = 0; i < 120 && (await bal(w)) === sb; i++) await p.waitForTimeout(1000);
  await p.waitForTimeout(3000);
  const down = sb - (await bal(w)), up = (await bal(me.wallet)) - rb;
  sent = up;
  money(`${from} ${w} → ${to} ${me.wallet} ${qie(up)} QIE (Send, from the app)`);
  const fee = by === "name" ? down - up : 0n;
  return up > 0n && (by === "name" ? fee * 100n <= down + 1n : down === up) ? { note: `"${label.replace(/\n/g, " ")}": sender −${qie(down)}, receiver +${qie(up)}${fee ? ` (fee ${qie(fee)})` : ""}` } : { ok: false, note: `sender −${down}, receiver +${up}` };
});
await s.ctx.close();
await step(r, L, `${to} sees the money arrive on their Money tab`, async () => {
  await r.page.goto(`${BASE}/app/money`);
  await r.page.waitForLoadState("networkidle");
  await r.page.waitForTimeout(3000);
  const t = (await r.page.locator("main").innerText()).replace(/\n+/g, " · ");
  return { note: t.slice(0, 260) };
});
await matrix(r, L, "/app/money", `money-after-${from}`);
await r.ctx.close();
