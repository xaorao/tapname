import { BASE, passkey, person, step } from "./lib.mjs";
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P5", "the commission's brief shows on step 2 as well as step 1", async () => {
  await c.page.goto(`${BASE}/app/deals`);
  await c.page.getByTestId("deal").first().waitFor({ timeout: 60_000 });
  const n = await c.page.getByTestId("deal").filter({ hasText: "QA-BRIEF" }).count();
  return n === 2 ? { note: "both steps show it" } : { ok: false, note: `${n} steps show it` };
});
await c.ctx.close();
