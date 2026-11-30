// P2: the lost phone tries to come back after its passkey was removed from the account.
import { BASE, passkey, person, step } from "./lib.mjs";

const c = await person(process.env.QA_PERSONA || "creator2", { size: "desktop", theme: "light" });
await passkey(c);
const p = c.page;
c.allow.push(/status of 404/); // the refusal is the point of this step; the browser logs it
await step(c, "P2", "the removed passkey tries to sign in", async () => {
  await p.goto(`${BASE}/app`);
  await p.getByRole("button", { name: "Sign in with your passkey" }).click();
  await p.waitForTimeout(8000);
  const text = (await p.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 400);
  const signedIn = await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account?.wallet ?? null);
  return { ok: signedIn === null, note: `signed in: ${signedIn ?? "no"}; screen: ${text}` };
});
await c.ctx.close();
