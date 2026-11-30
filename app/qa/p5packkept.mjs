// P5: the fan's live package session inside its cancel window shows as kept, with no button that would be refused.
import { readFileSync } from "node:fs";
import { BASE, EV, matrix, passkey, person, step } from "./lib.mjs";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const st = JSON.parse(readFileSync(`${EV}/notes/p5-held.json`, "utf8"));
const f = await person("p5backer2", { size: "desktop", theme: "dark" });
await passkey(f);
await step(f, "P5", "a session too close to its start is shown as kept, not offered back", async () => {
  await f.page.goto(`${BASE}/${handle}/book/${st.booking}`);
  await f.page.getByTestId("pack-mine").first().waitFor({ timeout: 60_000 });
  const t = (await f.page.getByTestId("pack").innerText()).replace(/\n+/g, " · ");
  const btn = await f.page.getByRole("button", { name: "Give it back" }).count();
  return /Too close to the start to give back/.test(t) && btn === 0 ? { note: t.slice(0, 200) } : { ok: false, note: `${t} | buttons ${btn}` };
});
await matrix(f, "P5", `/${handle}/book/${st.booking}`, "pack-kept");
await f.ctx.close();
