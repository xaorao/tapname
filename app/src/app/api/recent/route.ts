import { db } from "@/server/db";
import { handle } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { slugOf } from "@/server/labels";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** People this account has paid before, newest first, so paying them again is one tap. */
export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts().catch(() => undefined);
    const rows = db()
      .prepare("SELECT payee, MAX(id) AS last FROM receipts WHERE payer = ? GROUP BY payee ORDER BY last DESC LIMIT 12")
      .all(s.wallet.toLowerCase()) as { payee: string }[];
    return { people: rows.map((r) => slugOf(r.payee)).filter((x): x is string => !!x).slice(0, 6) };
  });
}
