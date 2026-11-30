// Return the creator's dollars to the QA wallet from the Send screen, paying in dollars, everything.
import { BASE, passkey, person, qusdc, step, wallets } from "./lib.mjs";
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P10", "the creator sends all their dollars back to the QA wallet from the Send screen", async () => {
  const p = c.page;
  const w = "0xAd169B5486E76c6E036868fDba0814103bAB952D";
  const c0 = await qusdc(w), r0 = await qusdc(wallets.qa.address);
  await p.goto(`${BASE}/send`);
  await p.locator("#to").fill(wallets.qa.address);
  await p.getByText(/A plain address/).first().waitFor({ timeout: 20_000 });
  await p.getByTestId("send-qusdc").click();
  await p.getByRole("button", { name: "Send everything" }).click();
  await p.getByRole("button", { name: /pay \$/ }).click();
  for (let i = 0; i < 90 && (await qusdc(w)) !== 0n; i++) await p.waitForTimeout(1000);
  const up = (await qusdc(wallets.qa.address)) - r0;
  return up === c0 && (await qusdc(w)) === 0n ? { note: `${Number(up) / 1e6} QUSDC back; creator at 0` } : { ok: false, note: `sent ${c0} arrived ${up}` };
});
await c.ctx.close();
