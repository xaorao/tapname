// P7 on the live site, used to return test money: each test account signs in with its saved passkey and sends
// everything to the trial fund from the Send screen, the way its owner would empty it.
import { existsSync, readFileSync } from "node:fs";
import { BASE, bal, env, money, passkey, person, qie, step } from "./lib.mjs";

const names = process.argv.slice(2);
for (const name of names) {
  if (!existsSync(`/Users/prateektripathi/hak/.secrets/qa-passkeys/${name}.json`)) { console.log("no key for", name); continue; }
  const who = await person(name, { size: "desktop", theme: "light", video: false });
  await passkey(who);
  const p = who.page;
  let wallet = null;
  await step(who, "P7", `send everything from ${name} to the trial fund`, async () => {
    await p.goto(`${BASE}/send`);
    const signIn = p.getByRole("button", { name: "Sign in with your passkey" });
    await Promise.race([signIn.waitFor({ timeout: 60_000 }), p.locator("#to").waitFor({ timeout: 60_000 })]).catch(() => {});
    if (await signIn.isVisible().catch(() => false)) await signIn.click();
    await p.locator("#to").waitFor({ timeout: 60_000 });
    wallet = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account?.wallet ?? null);
    const before = wallet ? await bal(wallet) : 0n;
    if (before === 0n) return { note: "account already empty" };
    await p.locator("#to").fill(env.MAINNET_FLOAT_ADDRESS);
    await p.getByText(/A plain address/).waitFor({ timeout: 20_000 });
    await p.getByRole("button", { name: "Send everything" }).click();
    await p.getByRole("button", { name: /pay \$/ }).click();
    for (let i = 0; i < 120 && (await bal(wallet)) !== 0n; i++) await p.waitForTimeout(1000);
    const after = await bal(wallet);
    if (after === 0n) money(`${name} ${wallet} → trial fund ${qie(before)} QIE (Send everything, from the app)`);
    return after === 0n ? { note: `${qie(before)} QIE sent; account at exactly 0` } : { ok: false, note: `left ${after}` };
  });
  await who.ctx.close();
}
