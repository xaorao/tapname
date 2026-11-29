import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { type Address, getAddress, isAddress, isAddressEqual } from "viem";
import type { StampsBlock } from "@/lib/blocks";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { pageByWallet } from "./pages";

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

const mac = (payload: string) => createHmac("sha256", env.sessionSecret()).update(`stamp:${payload}`).digest("base64url").slice(0, 22);

export type Card = { onCard: number; need: number; ready: boolean; code: string | null; earned: number; redeemed: number };

function counts(owner: Address, block: StampsBlock, buyer: Address) {
  const earned = (
    db()
      .prepare("SELECT COUNT(*) AS n FROM receipts WHERE payer = ? AND payee = ? AND usd_cents >= ?")
      .get(buyer.toLowerCase(), owner.toLowerCase(), Math.ceil(block.per * PRICE_TOLERANCE)) as { n: number }
  ).n;
  const redeemed = (db().prepare("SELECT COUNT(*) AS n FROM stamp_exchanges WHERE wallet = ? AND block_id = ? AND buyer = ?").get(owner.toLowerCase(), block.id, buyer.toLowerCase()) as { n: number }).n;
  return { earned, redeemed, full: Math.max(0, Math.floor(earned / block.need) - redeemed) };
}

/**
 * A buyer's stamp card with one seller. Stamps are the buyer's payments of at least the card's amount, read from
 * receipts, so nobody can add one by hand. A full card carries a signed code the seller exchanges for the reward.
 */
export async function cardOf(owner: Address, block: StampsBlock, buyer: Address): Promise<Card> {
  await syncReceipts(0).catch(() => undefined);
  const c = counts(owner, block, buyer);
  const ready = c.full > 0;
  const payload = `${owner.toLowerCase()}.${block.id}.${buyer.toLowerCase()}.${c.redeemed + 1}`;
  return {
    onCard: ready ? block.need : Math.max(0, c.earned - c.redeemed * block.need) % block.need,
    need: block.need,
    ready,
    code: ready ? `stamp.${payload}.${mac(payload)}` : null,
    earned: c.earned,
    redeemed: c.redeemed,
  };
}

/** The seller exchanges a full card for the reward. Each full card works once. */
export async function redeemStamps(seller: Address, code: string) {
  const parts = code.split(".");
  if (parts.length !== 6) throw new HttpError("That is not a reward code.");
  const [, owner, blockId, buyer, nRaw, sig] = parts;
  const expected = Buffer.from(mac(`${owner}.${blockId}.${buyer}.${nRaw}`));
  const given = Buffer.from(sig);
  const n = Number(nRaw);
  if (!isAddress(owner) || !isAddress(buyer) || !Number.isInteger(n) || n < 1 || expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw new HttpError("That reward code is not genuine.", 403);
  }
  if (!isAddressEqual(getAddress(owner), seller)) throw new HttpError("That card is for someone else's shop.", 403);
  const block = pageByWallet(seller)?.blocks.find((b) => b.id === blockId && b.type === "stamps");
  if (!block || block.type !== "stamps") throw new HttpError("That stamp card is no longer on your page.", 404);
  await syncReceipts(0).catch(() => undefined);
  const who = labelFor(buyer);
  const c = counts(seller, block, getAddress(buyer));
  if (n <= c.redeemed) {
    const at = (db().prepare("SELECT at FROM stamp_exchanges WHERE wallet = ? AND block_id = ? AND buyer = ? AND n = ?").get(seller.toLowerCase(), blockId, buyer, n) as { at: number } | undefined)?.at ?? now();
    return { ok: false, guest: who, already: true, message: `This card was already exchanged ${Math.max(1, Math.round((now() - at) / 60))} minutes ago.` };
  }
  if (n !== c.redeemed + 1 || c.full < 1) return { ok: false, guest: who, message: "This card is not full." };
  db().prepare("INSERT INTO stamp_exchanges (wallet, block_id, buyer, n, at) VALUES (?, ?, ?, ?, ?)").run(seller.toLowerCase(), blockId, buyer, n, now());
  return { ok: true, guest: who, reward: true, message: `${who} has a full card. Give them: ${block.reward}` };
}
