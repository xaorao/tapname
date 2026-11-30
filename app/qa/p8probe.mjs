import { BASE, person } from "./lib.mjs";
const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
const w = await person("p8wallet", { size: "desktop", theme: "light", video: false, extension: EXT });
const p = w.page;
w.ctx.on("page", (x) => console.log("NEW PAGE", x.url()));
await p.goto(`${BASE}/start`);
await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const found = [];
  window.addEventListener("eip6963:announceProvider", (e) => found.push(e.detail));
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  await new Promise((r) => setTimeout(r, 800));
  const out = { eip6963: found.map((d) => d.info), ethereum: !!window.ethereum, qie: Object.keys(window).filter((k) => /qie|ethereum/i.test(k)) };
  const prov = found[0]?.provider ?? window.ethereum;
  if (prov) {
    try { out.chain = await prov.request({ method: "eth_chainId" }); } catch (e) { out.chainErr = String(e?.message ?? e); }
    try { out.accounts = await prov.request({ method: "eth_accounts" }); } catch (e) { out.accErr = String(e?.message ?? e); }
    try { const t = setTimeout(() => {}, 0); out.req = await Promise.race([prov.request({ method: "eth_requestAccounts" }), new Promise((r) => setTimeout(() => r("still waiting after 20s"), 20000))]); clearTimeout(t); } catch (e) { out.reqErr = `${e?.code} ${e?.message ?? e}`; }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
for (const x of w.ctx.pages()) console.log("page", x.url());
await w.ctx.close();
