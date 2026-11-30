import { BASE, passkey, person, step } from "./lib.mjs";
const c = await person("creator1", { size: "desktop", theme: "light", video: false });
await passkey(c);
await step(c, "P9", "the creator removes the webhook; nothing more is sent", async () => {
  await c.page.goto(`${BASE}/app/developers`);
  await c.page.getByRole("button", { name: "Remove" }).click();
  return { note: await c.page.getByRole("status").filter({ hasText: /Removed/ }).first().innerText({ timeout: 30_000 }) };
});
await c.ctx.close();
