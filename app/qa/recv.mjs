// P1 follow-up: the receiver of the dollars page sees the dollars on their money tab.
import { readFileSync } from "node:fs";
import { mnemonicToAccount } from "viem/accounts";
import { BASE, matrix, person, qusdc, standInWallet, step } from "./lib.mjs";

const c = await person("cashier", { size: "desktop", theme: "dark" });
const acct = mnemonicToAccount(readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").match(/QA_WALLET_MNEMONIC="([^"]+)"/)[1]);
await standInWallet(c, `0x${Buffer.from(acct.getHdKey().privateKey).toString("hex")}`);
const held = await qusdc(acct.address);
await step(c, "P1", "the receiver's money tab counts the dollars received", async () => {
  await c.page.goto(`${BASE}/app/money`);
  const btn = c.page.getByRole("button", { name: /with QIE Wallet/ }).first();
  if (await btn.isVisible({ timeout: 6000 }).catch(() => false)) await btn.click();
  const parts = c.page.getByTestId("balance-parts");
  await parts.waitFor({ timeout: 60_000 });
  await c.page.waitForTimeout(5000);
  const t = await parts.innerText();
  const want = (Number(held) / 1e6).toFixed(Number(held) % 10_000 === 0 ? 2 : 3);
  return t.includes(`$${want} in dollars`) ? { note: `${await c.page.getByTestId("balance").innerText()} · ${t}; chain holds ${want} QUSDC` } : { ok: false, note: `${t}; chain holds ${want}` };
});
await matrix(c, "P1", "/app/money", "receiver-money-after-fix");
await c.ctx.close();
