// P6: the members' post body does not reach a signed-out stranger through the API either.
import { readFileSync } from "node:fs";
import { BASE, EV, person, step } from "./lib.mjs";
const { handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const s = await person("p5stranger", { size: "desktop", theme: "light" });
await step(s, "P6", "the members' post text is not in any answer a stranger can fetch", async () => {
  await s.page.goto(`${BASE}/${handle}/post/zk2w32j2eh`);
  const html = await s.page.content();
  const api = await s.page.evaluate(async (h) => {
    const owner = (await (await fetch(`/api/resolve?to=${h}`)).json()).payee;
    return (await fetch(`/api/posts?owner=${owner}&block=zk2w32j2eh`)).text();
  }, handle);
  return !html.includes("Pickle") && !api.includes("Pickle") ? { note: `page and /api/posts hold back the body (api: ${api.slice(0, 90)})` } : { ok: false, note: "leaked" };
});
await s.ctx.close();
