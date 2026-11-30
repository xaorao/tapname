// P7 on the live site: each person's Activity screen, read as they would, and checked against the chain: every row's
// amount must equal what that transaction moved for that account.
import { BASE, matrix, passkey, person, pub, step } from "./lib.mjs";

for (const name of process.argv.slice(2)) {
  const who = await person(name, { size: "desktop", theme: "light" });
  await passkey(who);
  await step(who, "P7", `${name} reads their activity, and every row matches the chain`, async () => {
    await who.page.goto(`${BASE}/app/activity`);
    await who.page.getByTestId("activity-row").first().waitFor({ timeout: 60_000 });
    const me = (await who.page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)).toLowerCase();
    const { rows } = await who.page.evaluate(async () => (await fetch("/api/activity?limit=100")).json());
    const bad = [];
    for (const r of rows.filter((x) => x.token === "QIE" && !x.fromHeld)) {
      // the chain's own record of this transaction, read independently of our database
      const trace = await pub.request({ method: "debug_traceTransaction", params: [r.tx, { tracer: "callTracer" }] });
      let net = 0n;
      const walk = (c) => {
        if (c.error) return;
        const v = c.value ? BigInt(c.value) : 0n;
        if (v > 0n && c.type !== "DELEGATECALL") {
          if (c.to?.toLowerCase() === me) net += v;
          if (c.from.toLowerCase() === me) net -= v;
        }
        for (const k of c.calls ?? []) walk(k);
      };
      walk(trace);
      const shown = (r.direction === "in" ? 1n : -1n) * BigInt(r.amount);
      const sameTx = rows.filter((x) => x.tx === r.tx && x.token === "QIE" && !x.fromHeld);
      const total = sameTx.reduce((s, x) => s + (x.direction === "in" ? 1n : -1n) * BigInt(x.amount), 0n);
      if (total !== net) bad.push(`${r.title} ${r.tx.slice(0, 10)} shown ${shown} chain ${net}`);
    }
    // nothing missing: every account here started at zero, so all its rows together must come to its balance now
    const sum = rows.filter((x) => x.token === "QIE" && !x.fromHeld).reduce((t, x) => t + (x.direction === "in" ? 1n : -1n) * BigInt(x.amount), 0n);
    const balance = await pub.getBalance({ address: me });
    if (rows.length < 100 && sum !== balance) bad.push(`rows add up to ${sum}, balance is ${balance}`);
    const lines = (await who.page.getByTestId("activity-row").allInnerTexts()).map((t) => t.replace(/\n+/g, " "));
    return bad.length === 0 ? { note: `${rows.length} rows, each matches the chain and together they equal the balance | ${lines.slice(0, 8).join(" / ")}` } : { ok: false, note: bad.join("; ") };
  });
  await matrix(who, "P7", "/app/activity", `activity-${name}`);
  await who.ctx.close();
}
