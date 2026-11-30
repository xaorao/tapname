// P8: the fan sends everything to the QA wallet's own address from the Send screen, so the real QIE Wallet can pay.
import { BASE, bal, money, passkey, person, qie, step, wallets } from "./lib.mjs";
const f = await person("p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, "P8", "the fan sends everything to the QIE Wallet user's address", async () => {
  const p = f.page;
  await p.goto(`${BASE}/send`);
  await p.locator("#to").waitFor({ timeout: 60_000 });
  const w = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const to = wallets.qa.address;
  const s0 = await bal(w), r0 = await bal(to);
  await p.locator("#to").fill(to);
  await p.getByText(/A plain address|QIE Wallet|jstss/).first().waitFor({ timeout: 20_000 });
  const hint = await p.locator("#to").locator("xpath=../..").innerText();
  await p.getByRole("button", { name: "Send everything" }).click();
  await p.getByRole("button", { name: /pay \$/ }).click();
  for (let i = 0; i < 120 && (await bal(w)) !== 0n; i++) await p.waitForTimeout(1000);
  const up = (await bal(to)) - r0;
  money(`fan ${w} → QA wallet ${to} ${qie(up)} QIE (Send everything, from the app)`);
  return up === s0 ? { note: `+${qie(up)} QIE; the screen named it: ${hint.replace(/\n+/g, " · ").slice(0, 120)}` } : { ok: false, note: `sent ${s0}, arrived ${up}` };
});
await f.ctx.close();
