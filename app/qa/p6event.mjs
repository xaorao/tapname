// P6 on the live site, a free event: the creator caps it at one guest, a guest takes the place, a second finds it
// full, the creator checks the ticket at the door (a forged code, the real one, the same one again), an account that
// does not own the event cannot check it, and the guest gives the place back.
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";

const L = "P6";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const id = "wlmth1j86i";
const url = `${BASE}/${handle}/e/${id}`;

const c = await person("creator1", { size: "desktop", theme: "light" });
await passkey(c);
await step(c, L, "the creator limits the free event to one guest", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^My event/ }).first().click();
  await c.page.getByLabel("Most guests").fill("1");
  await c.page.getByLabel("Most guests").blur();
  await c.page.waitForTimeout(3000);
  return { note: await c.page.getByTestId("save-status").innerText() };
});

const a = await person("p6guestA", { size: "desktop", theme: "dark" });
await passkey(a);
let code;
await step(a, L, "a guest takes the free place and gets a ticket", async () => {
  await a.page.goto(url);
  await a.page.getByRole("button", { name: "I am going (free)" }).click();
  await a.page.waitForURL(/./);
  await a.page.getByTestId("ticket").getByText("You are going!").waitFor({ timeout: 120_000 });
  await a.page.getByRole("img", { name: /Your ticket code/ }).waitFor();
  code = await a.page.evaluate(async ([h, b]) => {
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await (await fetch(`/api/events?owner=${owner}&block=${b}`)).json()).ticket;
  }, [handle, id]);
  return code?.split(".").length === 4 ? { note: (await a.page.getByTestId("ticket").innerText()).replace(/\n+/g, " · ") } : { ok: false, note: `code ${code}` };
});
await matrix(a, L, `/${handle}/e/${id}`, "event-ticket");

const b = await person("p4fan1", { size: "desktop", theme: "light" });
await passkey(b);
await step(b, L, "a second visitor finds the event full", async () => {
  await b.page.goto(url);
  await b.page.waitForLoadState("networkidle");
  const going = await b.page.getByRole("button", { name: /I am going/ }).count();
  return going === 0 ? { note: (await b.page.locator("main").innerText()).replace(/\n+/g, " · ").slice(0, 260) } : { ok: false, note: "still offered" };
});
await step(b, L, "someone who does not run the event cannot check its ticket", async () => {
  await b.page.goto(`${BASE}/app/checkin`);
  await b.page.getByLabel("Ticket or reward code").fill(code);
  await b.page.getByRole("button", { name: "Check this code" }).click();
  const t = await b.page.locator("p[role=alert]").innerText({ timeout: 30_000 });
  return /someone else's event/.test(t) ? { note: t } : { ok: false, note: t };
});

await step(c, L, "the creator sees the guest as coming", async () => {
  await c.page.goto(url);
  const g = c.page.getByTestId("guest");
  await g.first().waitFor({ timeout: 30_000 });
  const t = await g.allInnerTexts();
  return t.length === 1 && /coming/.test(t[0]) ? { note: t[0].replace(/\n+/g, " · ") } : { ok: false, note: t.join(" | ") };
});
await step(c, L, "at the door a forged code is refused", async () => {
  await c.page.getByRole("link", { name: "Check guests in" }).click();
  await c.page.getByLabel("Ticket or reward code").fill(code.slice(0, -3) + "AAA");
  await c.page.getByRole("button", { name: "Check this code" }).click();
  const t = await c.page.locator("p[role=alert]").innerText({ timeout: 30_000 });
  return /not genuine/.test(t) ? { note: t } : { ok: false, note: t };
});
await step(c, L, "the real ticket lets them in", async () => {
  await c.page.getByLabel("Ticket or reward code").fill(code);
  await c.page.getByRole("button", { name: "Check this code" }).click();
  const t = await c.page.getByTestId("checkin-result").innerText({ timeout: 30_000 });
  return /Let them in/.test(t) ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: t };
});
await step(c, L, "the same ticket a second time is already used", async () => {
  await c.page.getByLabel("Ticket or reward code").fill(code);
  await c.page.getByRole("button", { name: "Check this code" }).click();
  await c.page.getByTestId("checkin-result").getByText(/Already used/).waitFor({ timeout: 30_000 });
  return { note: (await c.page.getByTestId("checkin-result").innerText()).replace(/\n+/g, " · ") };
});
await matrix(c, L, "/app/checkin", "door");
await step(c, L, "the guest list now shows them as arrived", async () => {
  await c.page.goto(url);
  const t = await c.page.getByTestId("guest").first().innerText({ timeout: 30_000 });
  return /arrived/.test(t) ? { note: t.replace(/\n+/g, " · ") } : { ok: false, note: t };
});
await step(a, L, "the guest gives the place back and the event opens again", async () => {
  await a.page.goto(url);
  await a.page.getByRole("button", { name: "I cannot come" }).click();
  await a.page.getByTestId("ticket").waitFor({ state: "detached", timeout: 60_000 });
  await b.page.goto(url);
  await b.page.getByRole("button", { name: "I am going (free)" }).waitFor({ timeout: 30_000 });
  return { note: "place offered to the next visitor" };
});
await step(c, L, "the creator puts the guest limit back to none", async () => {
  await c.page.goto(`${BASE}/app`);
  await c.page.getByTestId("save-status").waitFor({ timeout: 60_000 });
  await c.page.getByRole("button", { name: /^My event/ }).first().click();
  await c.page.getByLabel("Most guests").fill("0");
  await c.page.getByLabel("Most guests").blur();
  await c.page.waitForTimeout(3000);
  return { note: await c.page.getByTestId("save-status").innerText() };
});
for (const x of [a, b, c]) await x.ctx.close();
