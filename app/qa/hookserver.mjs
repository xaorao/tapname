// P9: a shop's server, as a developer following our guide would write it. It receives Tapname webhooks, checks each
// signature with the developer kit, and keeps what arrived in a file the QA run reads. Port 4700.
import { appendFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { verifyWebhook } from "../../sdk/tapname.mjs";

const OUT = process.env.HOOK_OUT;
const secretFile = process.env.HOOK_SECRET_FILE;
createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    let secret = "";
    try { secret = readFileSync(secretFile, "utf8").trim(); } catch { secret = ""; }
    let verdict;
    try {
      const event = await verifyWebhook({ body, header: req.headers["tapname-signature"], secret });
      verdict = { ok: true, type: event.type, id: event.id, receipt: event.receipt?.id ?? null, usdCents: event.receipt?.usdCents ?? null };
    } catch (e) {
      verdict = { ok: false, error: String(e?.message ?? e) };
    }
    appendFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), path: req.url, header: req.headers["tapname-signature"] ? "present" : "missing", ...verdict }) + "\n");
    res.writeHead(verdict.ok ? 200 : 400, { "content-type": "text/plain" });
    res.end(verdict.ok ? "ok" : "bad signature");
  });
}).listen(4700, () => console.log("hook server on 4700"));
