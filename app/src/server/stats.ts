import "server-only";
import type { Address } from "viem";
import { blockRef, tierRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { standing } from "@/lib/levels";
import { db, now } from "./db";
import { labelFor, slugOf } from "./labels";
import type { Page } from "./pages";

const DAY = 86_400;
const today = () => Math.floor(now() / DAY);

/**
 * Counts one view of a page or one click on a block. Only a daily total is kept: no visitor is identified and
 * nothing about them is stored. The same browser is counted once a day per thing, by a short-lived memory of
 * a hash, so reloading does not inflate the numbers.
 */
const seenToday = new Map<string, number>();

export function recordSeen(owner: Address, kind: "view" | "click", blockId: string, visitorKey: string) {
  const day = today();
  const key = `${day}:${owner.toLowerCase()}:${kind}:${blockId}:${visitorKey}`;
  if (seenToday.has(key)) return;
  if (seenToday.size > 200_000) for (const [k, d] of seenToday) if (d !== day || seenToday.size > 150_000) seenToday.delete(k);
  seenToday.set(key, day);
  db()
    .prepare(
      `INSERT INTO stats (wallet, day, block_id, views, clicks) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(wallet, day, block_id) DO UPDATE SET views = views + excluded.views, clicks = clicks + excluded.clicks`,
    )
    .run(owner.toLowerCase(), day, blockId, kind === "view" ? 1 : 0, kind === "click" ? 1 : 0);
}

export type BlockStat = { id: string; title: string; type: string; clicks: number; rate: number | null; cents: number; payments: number };
export type Stats = {
  days: number;
  views: number;
  clicks: number;
  cents: number;
  payments: number;
  /** Payments per hundred page views, or null with no views. */
  payRate: number | null;
  byDay: { day: number; views: number; cents: number }[];
  blocks: BlockStat[];
  other: { cents: number; payments: number };
  escrow: { cents: number; payments: number };
};

/** What a page did over the last `days` days: views, clicks and money, in total and for each block. */
export function statsOf(page: Page, days: number): Stats {
  const wallet = page.wallet.toLowerCase();
  const from = today() - (days - 1);
  const rows = db().prepare("SELECT day, block_id, views, clicks FROM stats WHERE wallet = ? AND day >= ?").all(wallet, from) as { day: number; block_id: string; views: number; clicks: number }[];
  const pays = db().prepare("SELECT ref, source, usd_cents AS cents, time FROM receipts WHERE payee = ? AND time >= ?").all(wallet, from * DAY) as { ref: string; source: string; cents: number; time: number }[];

  const refToBlock = new Map<string, string>();
  for (const b of page.blocks) {
    refToBlock.set(blockRef(page.wallet, b.id).toLowerCase(), b.id);
    if (b.type === "club") for (const t of b.tiers) refToBlock.set(tierRef(page.wallet, b.id, t.id).toLowerCase(), b.id);
  }
  const money = new Map<string, { cents: number; payments: number }>();
  const other = { cents: 0, payments: 0 };
  const escrow = { cents: 0, payments: 0 };
  const add = (m: { cents: number; payments: number }, c: number) => {
    m.cents += c;
    m.payments += 1;
  };
  for (const p of pays) {
    const id = refToBlock.get(p.ref.toLowerCase());
    if (id) {
      if (!money.has(id)) money.set(id, { cents: 0, payments: 0 });
      add(money.get(id)!, p.cents);
    } else if (p.source === ADDR.escrow.toLowerCase()) add(escrow, p.cents);
    else add(other, p.cents);
  }

  const views = rows.filter((r) => r.block_id === "").reduce((n, r) => n + r.views, 0);
  const clicksBy = new Map<string, number>();
  for (const r of rows) if (r.block_id) clicksBy.set(r.block_id, (clicksBy.get(r.block_id) ?? 0) + r.clicks);
  const cents = pays.reduce((n, p) => n + p.cents, 0);
  const byDay = Array.from({ length: days }, (_, i) => {
    const day = from + i;
    return {
      day: day * DAY,
      views: rows.filter((r) => r.day === day && r.block_id === "").reduce((n, r) => n + r.views, 0),
      cents: pays.filter((p) => Math.floor(p.time / DAY) === day).reduce((n, p) => n + p.cents, 0),
    };
  });
  return {
    days,
    views,
    clicks: [...clicksBy.values()].reduce((a, b) => a + b, 0),
    cents,
    payments: pays.length,
    // People also pay from links that never show the page, so payments can outnumber page views. A rate above
    // 100% would mean nothing, so it is only given when it is a real share of the views.
    payRate: views > 0 && pays.length <= views ? Math.round((pays.length / views) * 1000) / 10 : null,
    byDay,
    blocks: page.blocks.map((b) => {
      const clicks = clicksBy.get(b.id) ?? 0;
      const m = money.get(b.id) ?? { cents: 0, payments: 0 };
      return { id: b.id, title: b.title, type: b.type, clicks, rate: views > 0 ? Math.round((clicks / views) * 1000) / 10 : null, ...m };
    }),
    other,
    escrow,
  };
}

export type Person = { who: string; slug: string | null; cents: number; payments: number; last: number; level: string; follows: boolean; member: boolean };

/**
 * Everyone connected to a page: people who paid and people who follow. A payer who asked not to be named on every
 * payment is listed as "Someone kind" with their totals, the same as on the wall.
 */
export function audienceOf(page: Page): Person[] {
  const wallet = page.wallet.toLowerCase();
  const payers = db()
    .prepare(
      `SELECT r.payer AS who, SUM(r.usd_cents) AS cents, COUNT(*) AS payments, MAX(r.time) AS last, MIN(COALESCE(n.anonymous, 0)) AS anon
       FROM receipts r LEFT JOIN notes n ON n.receipt_id = r.id WHERE r.payee = ? GROUP BY r.payer`,
    )
    .all(wallet) as { who: string; cents: number; payments: number; last: number; anon: number }[];
  const followers = new Map((db().prepare("SELECT follower, created_at FROM follows WHERE wallet = ?").all(wallet) as { follower: string; created_at: number }[]).map((f) => [f.follower, f.created_at]));
  const clubRefs = page.blocks.flatMap((b) => (b.type === "club" ? b.tiers.map((t) => tierRef(page.wallet, b.id, t.id).toLowerCase()) : []));
  const members = new Set(
    clubRefs.length
      ? (db().prepare(`SELECT DISTINCT payer FROM receipts WHERE payee = ? AND ref IN (${clubRefs.map(() => "?").join(",")})`).all(wallet, ...clubRefs) as { payer: string }[]).map((r) => r.payer)
      : [],
  );
  const out: Person[] = payers.map((p) => ({
    who: p.anon ? "Someone kind" : labelFor(p.who),
    slug: p.anon ? null : slugOf(p.who),
    cents: p.cents,
    payments: p.payments,
    last: p.last,
    level: standing(p.cents).name,
    follows: followers.has(p.who),
    member: members.has(p.who),
  }));
  const paid = new Set(payers.map((p) => p.who));
  for (const [f, at] of followers) {
    if (!paid.has(f)) out.push({ who: labelFor(f), slug: slugOf(f), cents: 0, payments: 0, last: at, level: "Follower", follows: true, member: false });
  }
  return out.sort((a, b) => b.cents - a.cents || b.last - a.last);
}

/** The audience as a spreadsheet file. Cells that a spreadsheet could read as a formula are made plain text. */
export function audienceCsv(people: Person[]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [["name", "level", "given_usd", "payments", "last_seen_utc", "follows", "member"]].concat(
    people.map((p) => [p.who, p.level, (p.cents / 100).toFixed(2), String(p.payments), new Date(p.last * 1000).toISOString(), p.follows ? "yes" : "no", p.member ? "yes" : "no"]),
  );
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
