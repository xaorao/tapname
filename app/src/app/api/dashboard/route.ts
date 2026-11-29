import { handle } from "@/server/http";
import { syncReceipts, totalsOf, wallOf } from "@/server/indexer";
import { labelFor, slugOf } from "@/server/labels";
import { db } from "@/server/db";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everything the owner's money and wall screens show, from the indexed copy of the chain. */
export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts().catch(() => undefined);
    const payee = s.wallet.toLowerCase();
    const dayStart = Math.floor(Date.now() / 86_400_000) * 86_400;
    const days = Array.from({ length: 7 }, (_, i) => dayStart - (6 - i) * 86_400);
    const rows = db()
      .prepare("SELECT (time / 86400) * 86400 AS day, SUM(usd_cents) AS cents, COUNT(*) AS n FROM receipts WHERE payee = ? AND time >= ? GROUP BY day")
      .all(payee, days[0]) as { day: number; cents: number; n: number }[];
    const byDay = new Map(rows.map((r) => [r.day, r]));
    return {
      totals: totalsOf(s.wallet),
      week: days.map((d) => ({ day: d, cents: byDay.get(d)?.cents ?? 0, payments: byDay.get(d)?.n ?? 0 })),
      recent: wallOf(s.wallet, 30).map((w) => ({
        id: w.id,
        who: labelFor(w.payer),
        slug: slugOf(w.payer),
        cents: w.usd_cents,
        amount: w.amount,
        token: w.token,
        time: w.time,
        body: w.body,
        reply: w.reply,
        private: !!w.private,
        anonymous: !!w.anonymous,
        hidden: !!w.hidden,
      })),
    };
  });
}
