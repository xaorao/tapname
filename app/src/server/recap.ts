import "server-only";
import type { Address } from "viem";
import { standing } from "@/lib/levels";
import { db } from "./db";
import { syncReceipts } from "./indexer";
import { labelFor, slugOf } from "./labels";

export type Recap = {
  year: number;
  /** What this account gave, leaving out payments it made without its name. */
  gave: { cents: number; payments: number; people: number; top: { who: string; slug: string | null; cents: number; level: string } | null; months: number };
  /** What this account received. These figures are public on the chain and on the ledger already. */
  got: { cents: number; payments: number; people: number; bestMonth: string | null };
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A year of an account's payments, summed from receipts. The same receipts always give the same recap. */
export async function recapOf(wallet: Address, year: number): Promise<Recap> {
  await syncReceipts().catch(() => undefined);
  const me = wallet.toLowerCase();
  const from = Date.UTC(year, 0, 1) / 1000;
  const to = Date.UTC(year + 1, 0, 1) / 1000;
  const given = db()
    .prepare(
      `SELECT r.payee AS payee, r.usd_cents AS cents, r.time AS time FROM receipts r LEFT JOIN notes n ON n.receipt_id = r.id
       WHERE r.payer = ? AND r.time >= ? AND r.time < ? AND COALESCE(n.anonymous, 0) = 0`,
    )
    .all(me, from, to) as { payee: string; cents: number; time: number }[];
  const byPayee = new Map<string, number>();
  for (const g of given) byPayee.set(g.payee, (byPayee.get(g.payee) ?? 0) + g.cents);
  const top = [...byPayee.entries()].sort((a, b) => b[1] - a[1])[0];
  const got = db().prepare("SELECT payer, usd_cents AS cents, time FROM receipts WHERE payee = ? AND time >= ? AND time < ?").all(me, from, to) as { payer: string; cents: number; time: number }[];
  const byMonth = new Array<number>(12).fill(0);
  for (const g of got) byMonth[new Date(g.time * 1000).getUTCMonth()] += g.cents;
  const best = byMonth.indexOf(Math.max(...byMonth));
  return {
    year,
    gave: {
      cents: given.reduce((n, g) => n + g.cents, 0),
      payments: given.length,
      people: byPayee.size,
      top: top ? { who: labelFor(top[0]), slug: slugOf(top[0]), cents: top[1], level: standing(top[1]).level > 0 ? standing(top[1]).name : "" } : null,
      months: new Set(given.map((g) => new Date(g.time * 1000).getUTCMonth())).size,
    },
    got: { cents: got.reduce((n, g) => n + g.cents, 0), payments: got.length, people: new Set(got.map((g) => g.payer)).size, bestMonth: got.length ? MONTHS[best] : null },
  };
}
