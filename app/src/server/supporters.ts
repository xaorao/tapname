import "server-only";
import type { Address } from "viem";
import { type Standing, type Streak, standing, streak } from "@/lib/levels";
import { db, now } from "./db";
import { syncReceipts } from "./indexer";
import { labelFor, slugOf } from "./labels";

export type Support = { standing: Standing; streak: Streak; payments: number };

/** One person's support of another, from every trusted receipt between them. */
export function supportOf(payer: Address | string, payee: Address | string, upToId?: number): Support {
  const rows = db()
    .prepare(`SELECT usd_cents AS cents, time FROM receipts WHERE payer = ? AND payee = ?${upToId ? " AND id <= ?" : ""}`)
    .all(...([payer.toLowerCase(), payee.toLowerCase(), ...(upToId ? [upToId] : [])] as (string | number)[])) as { cents: number; time: number }[];
  return {
    standing: standing(rows.reduce((n, r) => n + r.cents, 0)),
    streak: streak(rows.map((r) => r.time), now()),
    payments: rows.length,
  };
}

export type Badge = { who: string; slug: string | null; level: number; name: string; cents: number; months: number };

/**
 * Everyone an account supports, with the level reached for each. Payments the supporter asked to keep unnamed
 * are left out, so this public record never reveals what they chose to hide.
 */
export async function badgesOf(payer: Address): Promise<Badge[]> {
  await syncReceipts().catch(() => undefined);
  const rows = db()
    .prepare(
      `SELECT r.payee AS payee, SUM(r.usd_cents) AS cents FROM receipts r
       LEFT JOIN notes n ON n.receipt_id = r.id
       WHERE r.payer = ? AND COALESCE(n.anonymous, 0) = 0 GROUP BY r.payee ORDER BY cents DESC LIMIT 100`,
    )
    .all(payer.toLowerCase()) as { payee: string; cents: number }[];
  return rows
    .map((r) => {
      const s = standing(r.cents);
      const times = (db().prepare("SELECT time FROM receipts WHERE payer = ? AND payee = ?").all(payer.toLowerCase(), r.payee) as { time: number }[]).map((t) => t.time);
      return { who: labelFor(r.payee), slug: slugOf(r.payee), level: s.level, name: s.name, cents: r.cents, months: streak(times, now()).months };
    })
    .filter((b) => b.level > 0);
}
