// P6: the ticket screen after the layout fix, in all four looks. The guest takes the free place, then gives it back.
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const url = `${BASE}/${handle}/e/wlmth1j86i`;
const a = await person("p6guestA", { size: "phone", theme: "light" });
await passkey(a);
await step(a, "P6", "the ticket sits right under the event details", async () => {
  await a.page.goto(url);
  await a.page.waitForLoadState("networkidle");
  await a.page.waitForTimeout(2000);
  if ((await a.page.getByTestId("ticket").count()) === 0) await a.page.getByRole("button", { name: "I am going (free)" }).click();
  await a.page.getByTestId("ticket").waitFor({ timeout: 60_000 });
  const gap = await a.page.evaluate(() => {
    const t = document.querySelector("[data-testid=ticket]").getBoundingClientRect();
    const going = [...document.querySelectorAll("p,span,div")].find((x) => /person going|people going/.test(x.textContent ?? "") && x.children.length === 0)?.getBoundingClientRect();
    return Math.round(t.top - (going?.bottom ?? 0));
  });
  return gap < 60 ? { note: `gap above the ticket ${gap}px` } : { ok: false, note: `gap ${gap}px` };
});
await matrix(a, "P6", `/${handle}/e/wlmth1j86i`, "event-ticket-after");
await a.page.goto(url);
await a.page.getByRole("button", { name: "I cannot come" }).click();
await a.page.getByTestId("ticket").waitFor({ state: "detached", timeout: 60_000 });
await a.ctx.close();
