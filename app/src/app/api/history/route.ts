import { zeroAddress } from "viem";
import { CHAIN, QUSDC_DECIMALS } from "@/lib/config";
import { db } from "@/server/db";
import { type ReceiptRow, syncReceipts } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { getSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cell = (v: string | number) => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every payment the signed-in account made or received, as a spreadsheet file. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Please sign in first.", { status: 401 });
  await syncReceipts().catch(() => undefined);
  const me = s.wallet.toLowerCase();
  const rows = db().prepare("SELECT * FROM receipts WHERE payer = ? OR payee = ? ORDER BY id DESC LIMIT 20000").all(me, me) as ReceiptRow[];
  const amount = (r: ReceiptRow) => (r.token === zeroAddress ? (Number(BigInt(r.amount) / 10n ** 14n) / 10_000).toFixed(4) : (Number(r.amount) / 10 ** QUSDC_DECIMALS).toFixed(2));
  const lines = [["receipt", "when_utc", "direction", "other_party", "amount", "currency", "about_usd", "transaction", "explorer"]].concat(
    rows.map((r) => {
      const out = r.payer === me;
      return [String(r.id), new Date(r.time * 1000).toISOString(), out ? "paid" : "received", labelFor(out ? r.payee : r.payer), amount(r), r.token === zeroAddress ? "QIE" : "QUSDC", (r.usd_cents / 100).toFixed(2), r.tx_hash, `${CHAIN.explorer}/tx/${r.tx_hash}`];
    }),
  );
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\n") + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tapname-history.csv"', "Cache-Control": "private, no-store" },
  });
}
