// P6: an account that does not run the event cannot check its ticket. The guest takes a place, then tries their own code.
import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person, step } from "./lib.mjs";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const id = "wlmth1j86i";
const a = await person("p6guestA", { size: "desktop", theme: "dark" });
await passkey(a);
// the refusal is the server answering 403, which the browser also logs; that log line is expected here and only here
await step(a, "P6", "the guest makes their own page, as an organiser of another event would", async () => {
  await a.page.goto(`${BASE}/`);
  const has = await a.page.evaluate(async () => !!(await (await fetch("/api/account/me")).json()).account?.page);
  if (!has) {
    const name = `qadoor${Date.now().toString(36).slice(-5)}`;
    await a.page.goto(`${BASE}/start?name=${name}`);
    await a.page.getByRole("button", { name: /Claim it with Face ID|Claim this name/ }).first().click();
    const lock = a.page.getByRole("button", { name: "Lock it with Face ID" });
    if (await lock.isVisible({ timeout: 10_000 }).catch(() => false)) await lock.click();
    await a.page.waitForURL(/\/app/, { timeout: 120_000 });
    return { note: `page ${name}` };
  }
  return { note: "already has a page" };
});
a.allow.push(/status of 403/);
await step(a, "P6", "a guest who does not run the event cannot check a ticket for it at the door", async () => {
  await a.page.goto(`${BASE}/${handle}/e/${id}`);
  const join = a.page.getByRole("button", { name: "I am going (free)" });
  await a.page.waitForLoadState("networkidle");
  await a.page.waitForTimeout(2000);
  if ((await a.page.getByTestId("ticket").count()) === 0) await join.click();
  await a.page.getByTestId("ticket").getByText("You are going!").waitFor({ timeout: 120_000 });
  const code = await a.page.evaluate(async ([h, b]) => {
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await (await fetch(`/api/events?owner=${owner}&block=${b}`)).json()).ticket;
  }, [handle, id]);
  console.log("CODE", String(code).slice(0, 12), String(code).length);
  await a.page.goto(`${BASE}/app/checkin`);
  await a.page.getByLabel("Ticket or reward code").fill(code);
  await a.page.getByRole("button", { name: "Check this code" }).click();
  const t = await a.page.locator("p[role=alert]").innerText({ timeout: 30_000 });
  await a.page.goto(`${BASE}/${handle}/e/${id}`);
  await a.page.getByRole("button", { name: "I cannot come" }).click();
  await a.page.getByTestId("ticket").waitFor({ state: "detached", timeout: 60_000 });
  return /someone else's event/.test(t) ? { note: `${t} (place given back afterwards)` } : { ok: false, note: t };
});
a.allow.pop();
await a.ctx.close();
