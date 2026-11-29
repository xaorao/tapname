import "server-only";
import type { Address } from "viem";
import type { Block } from "@/lib/blocks";
import { db, now } from "./db";
import { HttpError } from "./http";
import { pageByWallet } from "./pages";

/** Following is free and holds no money: it only decides whose new things appear in the follower's feed. */
export function follow(follower: Address, wallet: Address) {
  if (follower.toLowerCase() === wallet.toLowerCase()) throw new HttpError("You cannot follow yourself.");
  if (!pageByWallet(wallet)) throw new HttpError("There is no page to follow.", 404);
  db().prepare("INSERT OR IGNORE INTO follows (follower, wallet, created_at) VALUES (?, ?, ?)").run(follower.toLowerCase(), wallet.toLowerCase(), now());
}

export function unfollow(follower: Address, wallet: Address) {
  db().prepare("DELETE FROM follows WHERE follower = ? AND wallet = ?").run(follower.toLowerCase(), wallet.toLowerCase());
}

export function isFollowing(follower: Address | null, wallet: Address): boolean {
  if (!follower) return false;
  return !!db().prepare("SELECT 1 FROM follows WHERE follower = ? AND wallet = ?").get(follower.toLowerCase(), wallet.toLowerCase());
}

export function followerCount(wallet: Address | string): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM follows WHERE wallet = ?").get(wallet.toLowerCase()) as { n: number }).n;
}

export type FeedItem = { who: string; slug: string; kind: string; title: string; detail: string; href: string; at: number };

const KIND: Partial<Record<Block["type"], { kind: string; path: string }>> = {
  post: { kind: "post", path: "post" },
  product: { kind: "product", path: "p" },
  event: { kind: "event", path: "e" },
  club: { kind: "club", path: "club" },
  booking: { kind: "booking", path: "book" },
  ask: { kind: "paid question", path: "ask" },
  campaign: { kind: "campaign", path: "fund" },
  course: { kind: "course", path: "course" },
  commission: { kind: "commission", path: "hire" },
};

/** The newest things from the people an account follows, newest first. Hidden and removed blocks are left out. */
export function feedOf(follower: Address, limit = 40): FeedItem[] {
  const rows = db()
    .prepare(
      `SELECT t.wallet AS wallet, t.block_id AS block_id, t.first_seen AS at FROM block_times t
       JOIN follows f ON f.wallet = t.wallet AND f.follower = ? ORDER BY t.first_seen DESC, t.rowid DESC LIMIT 200`,
    )
    .all(follower.toLowerCase()) as { wallet: string; block_id: string; at: number }[];
  const pages = new Map<string, ReturnType<typeof pageByWallet>>();
  const out: FeedItem[] = [];
  for (const r of rows) {
    if (!pages.has(r.wallet)) pages.set(r.wallet, pageByWallet(r.wallet as Address));
    const page = pages.get(r.wallet);
    const b = page?.blocks.find((x) => x.id === r.block_id && !x.hidden);
    const k = b && KIND[b.type];
    if (!page || !b || !k || !("title" in b)) continue;
    const detail = b.type === "post" ? b.preview : b.type === "event" ? `${new Date(b.startsAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}${b.city ? `, ${b.city}` : ""}` : "";
    out.push({ who: page.displayName || page.handle, slug: page.handle, kind: k.kind, title: b.title, detail, href: `/${page.handle}/${k.path}/${b.id}`, at: r.at });
    if (out.length >= limit) break;
  }
  return out;
}

export function followingOf(follower: Address): { who: string; slug: string }[] {
  const rows = db().prepare("SELECT wallet FROM follows WHERE follower = ? ORDER BY created_at DESC LIMIT 200").all(follower.toLowerCase()) as { wallet: string }[];
  return rows.flatMap((r) => {
    const p = pageByWallet(r.wallet as Address);
    return p ? [{ who: p.displayName || p.handle, slug: p.handle }] : [];
  });
}
