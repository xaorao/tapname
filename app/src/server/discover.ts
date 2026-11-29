import "server-only";
import type { Block } from "@/lib/blocks";
import { blocks as blocksSchema } from "@/lib/blocks";
import { db } from "./db";
import { syncReceipts } from "./indexer";

export type Sort = "trending" | "new" | "top";
export type Listing = { handle: string; displayName: string; bio: string; theme: string; supporters: number; followers: number };

/**
 * Pages for Discover. "Trending" and "top" rank by the number of different people who paid, in the last 7 days or
 * ever: a count of people, not of money, so one large payment cannot buy the first place. Owners can opt out.
 */
export async function discover(sort: Sort, q: string, limit = 30): Promise<Listing[]> {
  await syncReceipts().catch(() => undefined);
  const since = sort === "trending" ? Math.floor(Date.now() / 1000) - 7 * 86400 : 0;
  const like = `%${q.toLowerCase().replace(/[%_\\]/g, "")}%`;
  const order = sort === "new" ? "p.created_at DESC" : "supporters DESC, followers DESC, p.created_at DESC";
  return db()
    .prepare(
      `SELECT p.handle AS handle, p.display_name AS displayName, p.bio AS bio, p.theme AS theme,
              (SELECT COUNT(DISTINCT r.payer) FROM receipts r WHERE r.payee = p.wallet AND r.time >= ?) AS supporters,
              (SELECT COUNT(*) FROM follows f WHERE f.wallet = p.wallet) AS followers
       FROM pages p
       WHERE p.listed = 1 AND (lower(p.handle) LIKE ? OR lower(p.display_name) LIKE ? OR lower(p.bio) LIKE ?)
       ORDER BY ${order} LIMIT ?`,
    )
    .all(since, like, like, like, limit) as Listing[];
}

export type EventListing = { id: string; slug: string; who: string; title: string; startsAt: string; city: string; online: boolean; price: number };

/**
 * Upcoming events on pages that are listed in Discover, soonest first, with the cities that have any.
 * An online event's link is never shown here; it is given only on a ticket.
 */
export function upcomingEvents(city: string, limit = 60): { events: EventListing[]; cities: string[] } {
  const rows = db().prepare("SELECT handle, display_name, blocks FROM pages WHERE listed = 1 ORDER BY updated_at DESC LIMIT 2000").all() as { handle: string; display_name: string; blocks: string }[];
  const now = Date.now();
  const all: EventListing[] = [];
  for (const r of rows) {
    if (!r.blocks.includes('"event"')) continue;
    let parsed: Block[] = [];
    try {
      const p = blocksSchema.safeParse(JSON.parse(r.blocks));
      parsed = p.success ? p.data : [];
    } catch {
      parsed = [];
    }
    for (const b of parsed) {
      if (b.type !== "event" || b.hidden || Date.parse(b.startsAt) < now) continue;
      all.push({ id: b.id, slug: r.handle, who: r.display_name || r.handle, title: b.title, startsAt: b.startsAt, city: b.city, online: /^https?:\/\//i.test(b.place), price: b.price });
    }
  }
  const counts = new Map<string, { name: string; n: number }>();
  for (const e of all) {
    if (!e.city) continue;
    const k = e.city.toLowerCase();
    counts.set(k, { name: counts.get(k)?.name ?? e.city, n: (counts.get(k)?.n ?? 0) + 1 });
  }
  const want = city.toLowerCase();
  return {
    events: all.filter((e) => !want || e.city.toLowerCase().includes(want)).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, limit),
    cities: [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 12).map((c) => c.name),
  };
}
