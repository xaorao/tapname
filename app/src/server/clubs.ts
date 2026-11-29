import "server-only";
import { type Address, isAddressEqual } from "viem";
import { type ClubBlock, type PostBlock, tierRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { type Payment, paidUntil } from "@/lib/membership";
import { db, now } from "./db";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { type Page, pageByWallet } from "./pages";
import { LEVELS } from "@/lib/levels";
import { supportOf } from "./supporters";

export type Membership = { tierId: string; tierIndex: number; tierName: string; until: number; trial?: boolean };

function payments(payer: Address, owner: Address, ref: string): Payment[] {
  return db()
    .prepare("SELECT time, usd_cents AS cents FROM receipts WHERE payer = ? AND payee = ? AND ref = ? AND source = ?")
    .all(payer.toLowerCase(), owner.toLowerCase(), ref, ADDR.checkout.toLowerCase()) as Payment[];
}

/**
 * The best seat `viewer` holds in a club right now, or null. It is worked out from receipts our checkout wrote on
 * the chain: paid by this account, to this owner, for this seat, and worth at least a month's price.
 */
export async function membershipOf(viewer: Address | null, owner: Address, club: ClubBlock, at = now()): Promise<Membership | null> {
  if (!viewer) return null;
  // Always read up to the newest block: someone who has just paid must get in at once, not a moment later.
  await syncReceipts(0).catch(() => undefined);
  let best: Membership | null = null;
  club.tiers.forEach((t, i) => {
    const until = paidUntil(payments(viewer, owner, tierRef(owner, club.id, t.id)), t.price);
    if (until > at && (!best || i > best.tierIndex)) best = { tierId: t.id, tierIndex: i, tierName: t.name, until };
  });
  if (best) return best;
  // No paid seat: a free trial, if one was taken and is still running, gives the cheapest seat.
  const trial = db().prepare("SELECT until FROM trials WHERE wallet = ? AND block_id = ? AND member = ?").get(owner.toLowerCase(), club.id, viewer.toLowerCase()) as { until: number } | undefined;
  if (trial && trial.until > at) return { tierId: club.tiers[0].id, tierIndex: 0, tierName: club.tiers[0].name, until: trial.until, trial: true };
  return null;
}

export type Gate = {
  allowed: boolean;
  why: "public" | "owner" | "member" | "supporter" | "not-signed-in" | "not-member" | "seat-too-low" | "level-too-low" | "club-gone";
  needs?: { clubId: string; tierId: string; tierName: string; price: number };
  /** For a post that needs a supporter level: the level, its name, and how much more the reader must give. */
  level?: { level: number; name: string; toGo: number };
};

/** May `viewer` read the whole of this post? A dearer seat reads everything a cheaper seat can. */
export async function canRead(viewer: Address | null, page: Page, post: PostBlock): Promise<Gate> {
  if (!post.audience) return { allowed: true, why: "public" };
  if (viewer && isAddressEqual(viewer, page.wallet)) return { allowed: true, why: "owner" };
  if (post.audience.startsWith("level:")) {
    const want = LEVELS.find((l) => l.level === Number(post.audience.slice(6)))!;
    if (!viewer) return { allowed: false, why: "not-signed-in", level: { level: want.level, name: want.name, toGo: want.from } };
    await syncReceipts(0).catch(() => undefined);
    const have = supportOf(viewer, page.wallet).standing;
    return have.level >= want.level ? { allowed: true, why: "supporter" } : { allowed: false, why: "level-too-low", level: { level: want.level, name: want.name, toGo: want.from - have.cents } };
  }
  const [clubId, tierId] = post.audience.split(":");
  const club = page.blocks.find((b) => b.id === clubId && b.type === "club");
  const need = club?.type === "club" ? club.tiers.findIndex((t) => t.id === tierId) : -1;
  // If the club or seat was deleted, the post stays closed rather than opening to everyone.
  if (!club || club.type !== "club" || need < 0) return { allowed: false, why: "club-gone" };
  const needs = { clubId, tierId, tierName: club.tiers[need].name, price: club.tiers[need].price };
  if (!viewer) return { allowed: false, why: "not-signed-in", needs };
  const m = await membershipOf(viewer, page.wallet, club);
  if (!m) return { allowed: false, why: "not-member", needs };
  return m.tierIndex >= need ? { allowed: true, why: "member" } : { allowed: false, why: "seat-too-low", needs };
}

export function postBody(owner: Address, blockId: string): string {
  const r = db().prepare("SELECT secret FROM deliverables WHERE wallet = ? AND block_id = ? AND kind = 'post'").get(owner.toLowerCase(), blockId) as { secret: string } | undefined;
  return r?.secret ?? "";
}

export function setPostBody(owner: Address, blockId: string, body: string) {
  if (!pageByWallet(owner)?.blocks.some((b) => b.id === blockId && b.type === "post")) throw new HttpError("Save the post on your page first.", 404);
  db()
    .prepare(
      `INSERT INTO deliverables (wallet, block_id, kind, secret) VALUES (?, ?, 'post', ?)
       ON CONFLICT(wallet, block_id) DO UPDATE SET kind = 'post', secret = excluded.secret`,
    )
    .run(owner.toLowerCase(), blockId, body);
}

export type Member = { payer: string; tierName: string; until: number };

/** Everyone holding a seat in any of the owner's clubs right now. */
export async function membersOf(owner: Address): Promise<Member[]> {
  await syncReceipts().catch(() => undefined);
  const page = pageByWallet(owner);
  const out = new Map<string, Member>();
  const at = now();
  for (const club of page?.blocks ?? []) {
    if (club.type !== "club") continue;
    club.tiers.forEach((t) => {
      const ref = tierRef(owner, club.id, t.id);
      const payers = db().prepare("SELECT DISTINCT payer FROM receipts WHERE payee = ? AND ref = ?").all(owner.toLowerCase(), ref) as { payer: string }[];
      for (const { payer } of payers) {
        const until = paidUntil(payments(payer as Address, owner, ref), t.price);
        const have = out.get(payer);
        if (until > at && (!have || until > have.until)) out.set(payer, { payer, tierName: t.name, until });
      }
    });
  }
  return [...out.values()].sort((a, b) => b.until - a.until);
}

/** How many people hold each seat right now, by seat id. Used to show and enforce a seat's limit. */
export async function seatsTaken(owner: Address, club: ClubBlock): Promise<Record<string, number>> {
  await syncReceipts(0).catch(() => undefined);
  const at = now();
  const out: Record<string, number> = {};
  for (const t of club.tiers) {
    const ref = tierRef(owner, club.id, t.id);
    const payers = db().prepare("SELECT DISTINCT payer FROM receipts WHERE payee = ? AND ref = ?").all(owner.toLowerCase(), ref) as { payer: string }[];
    out[t.id] = payers.filter(({ payer }) => paidUntil(payments(payer as Address, owner, ref), t.price) > at).length;
  }
  return out;
}

/**
 * Starts a free trial of a club's cheapest seat. One per account per club, for the number of days the owner set,
 * and never for someone who is or was a paying member.
 */
export async function startTrial(member: Address, owner: Address, club: ClubBlock): Promise<Membership> {
  if (!club.trialDays) throw new HttpError("This club has no free trial.", 409);
  if (isAddressEqual(member, owner)) throw new HttpError("This is your own club.", 409);
  const had = db().prepare("SELECT until FROM trials WHERE wallet = ? AND block_id = ? AND member = ?").get(owner.toLowerCase(), club.id, member.toLowerCase());
  if (had) throw new HttpError("You have already had the free trial of this club.", 409);
  await syncReceipts(0).catch(() => undefined);
  const paidBefore = club.tiers.some((t) => payments(member, owner, tierRef(owner, club.id, t.id)).length > 0);
  if (paidBefore) throw new HttpError("The free trial is for people who have not been members before.", 409);
  const until = now() + club.trialDays * 86400;
  db().prepare("INSERT INTO trials (wallet, block_id, member, until, created_at) VALUES (?, ?, ?, ?, ?)").run(owner.toLowerCase(), club.id, member.toLowerCase(), until, now());
  return { tierId: club.tiers[0].id, tierIndex: 0, tierName: club.tiers[0].name, until, trial: true };
}
