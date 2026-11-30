// P4 follow-up: the brush-pack buyer sees their own licence key, and nobody else can.
import { readFileSync } from "node:fs";
import { BASE, EV, passkey, person, step } from "./lib.mjs";
const { wallet: owner, handle } = JSON.parse(readFileSync(`${EV}/notes/creator1.json`, "utf8"));
const block = process.argv[2];
const f = await person("p4fan3", { size: "desktop", theme: "light", video: false });
await passkey(f);
await step(f, "P4", "the buyer sees one licence key of their own; the public page holds none", async () => {
  await f.page.goto(`${BASE}/${handle}/p/${block}`);
  await f.page.getByTestId("unlocked").waitFor({ timeout: 60_000 });
  const t = await f.page.getByTestId("unlocked").innerText();
  const key = (t.match(/BRUSH-[A-Z]{4}-\d{4}/) || [])[0];
  const pub = await (await fetch(`${BASE}/${handle}/p/${block}`)).text();
  const api = await (await fetch(`${BASE}/api/products?owner=${owner}&block=${block}`)).json();
  return key && !/BRUSH-/.test(pub) && !api.secret ? { note: `key ${key}; a stranger's page and API show no key` } : { ok: false, note: `key ${key}; public has key ${/BRUSH-/.test(pub)}; stranger api secret ${api.secret}` };
});
await f.ctx.close();
