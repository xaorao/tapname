import { BASE, passkey, person, step } from "./lib.mjs";
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P10", "the audience calls people who gave under $1 new supporters", async () => {
  await c.page.goto(`${BASE}/app/audience`);
  await c.page.getByTestId("person").first().waitFor({ timeout: 60_000 });
  const t = (await c.page.getByTestId("person").allInnerTexts()).join(" | ");
  return /New supporter/.test(t) && !/Not a supporter yet/.test(t) ? { note: t.replace(/\n+/g, " ").slice(0, 300) } : { ok: false, note: t.slice(0, 300) };
});
await c.ctx.close();
