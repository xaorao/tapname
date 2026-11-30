// P8: the creator sends everything to the QIE Wallet user's address from the Send screen.
import { BASE, bal, money, passkey, person, qie, step, wallets } from "./lib.mjs";
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P8", "the creator sends everything to the QIE Wallet user's address", async () => {
  const p = c.page;
  await p.goto(`${BASE}/send`);
  await p.locator("#to").waitFor({ timeout: 60_000 });
  const w = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const s0 = await bal(w), r0 = await bal(wallets.qa.address);
  await p.locator("#to").fill(wallets.qa.address);
  await p.getByText(/A plain address/).first().waitFor({ timeout: 20_000 });
  await p.getByRole("button", { name: "Send everything" }).click();
  await p.getByRole("button", { name: /pay \$/ }).click();
  for (let i = 0; i < 120 && (await bal(w)) !== 0n; i++) await p.waitForTimeout(1000);
  const up = (await bal(wallets.qa.address)) - r0;
  money(`creator ${w} → QA wallet ${qie(up)} QIE (Send everything)`);
  return up === s0 ? { note: `+${qie(up)} QIE` } : { ok: false, note: `sent ${s0} arrived ${up}` };
});
await c.ctx.close();
