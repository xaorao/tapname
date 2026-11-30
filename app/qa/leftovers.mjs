// Every QA test account, found from its saved passkey, with what it still holds: what must be returned at the end.
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bal, qie, qusdc } from "./lib.mjs";
const db = new DatabaseSync("/Users/prateektripathi/hak/app/data/mainnet/app.sqlite", { readOnly: true });
const dir = "/Users/prateektripathi/hak/.secrets/qa-passkeys";
let total = 0n;
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const [c] = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const id = c.credentialId;
  const variants = [id, id.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")];
  const row = variants.map((v) => db.prepare("SELECT wallet FROM credentials WHERE credential_id = ?").get(v)).find(Boolean);
  if (!row) { console.log(f, "no account found"); continue; }
  const q = await bal(row.wallet), u = await qusdc(row.wallet);
  total += q;
  if (q > 0n || u > 0n) console.log(f.replace(".json", ""), row.wallet, qie(q), "QIE", Number(u) / 1e6, "QUSDC");
}
console.log("total QIE in test accounts", qie(total));
process.exit(0);
