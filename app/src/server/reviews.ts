import "server-only";
import type { Address } from "viem";
import type { ProductBlock } from "@/lib/blocks";
import { db, now } from "./db";
import { HttpError } from "./http";
import { labelFor } from "./labels";
import { accessTo } from "./products";

export type Review = { who: string; stars: number; body: string; reply: string; receiptId: number; createdAt: number; mine: boolean };

/**
 * A review can be written only by an account the chain shows bought this product at its price. One per buyer;
 * writing again replaces it. The seller can answer but cannot remove or edit a review.
 */
export async function writeReview(buyer: Address, owner: Address, product: ProductBlock, stars: number, body: string) {
  const access = await accessTo(buyer, owner, product);
  if (access.why === "owner") throw new HttpError("You cannot review your own product.", 403);
  if (!access.allowed || access.why !== "bought" || !access.receiptId) throw new HttpError("Only people who bought this can review it.", 403);
  db()
    .prepare(
      `INSERT INTO reviews (wallet, block_id, buyer, receipt_id, stars, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(wallet, block_id, buyer) DO UPDATE SET stars = excluded.stars, body = excluded.body, receipt_id = excluded.receipt_id, created_at = excluded.created_at`,
    )
    .run(owner.toLowerCase(), product.id, buyer.toLowerCase(), access.receiptId, stars, body, now());
}

export function replyToReview(owner: Address, blockId: string, buyerLabel: string, reply: string) {
  const rows = db().prepare("SELECT buyer FROM reviews WHERE wallet = ? AND block_id = ?").all(owner.toLowerCase(), blockId) as { buyer: string }[];
  const target = rows.find((r) => labelFor(r.buyer) === buyerLabel);
  if (!target) throw new HttpError("No such review.", 404);
  db().prepare("UPDATE reviews SET reply = ? WHERE wallet = ? AND block_id = ? AND buyer = ?").run(reply, owner.toLowerCase(), blockId, target.buyer);
}

export function reviewsOf(owner: Address, blockId: string, viewer: Address | null): { reviews: Review[]; average: number; count: number } {
  const rows = db().prepare("SELECT buyer, receipt_id, stars, body, reply, created_at FROM reviews WHERE wallet = ? AND block_id = ? ORDER BY created_at DESC LIMIT 100").all(owner.toLowerCase(), blockId) as {
    buyer: string;
    receipt_id: number;
    stars: number;
    body: string;
    reply: string;
    created_at: number;
  }[];
  const reviews = rows.map((r) => ({ who: labelFor(r.buyer), stars: r.stars, body: r.body, reply: r.reply, receiptId: r.receipt_id, createdAt: r.created_at, mine: !!viewer && viewer.toLowerCase() === r.buyer }));
  const count = reviews.length;
  return { reviews, count, average: count ? Math.round((reviews.reduce((n, r) => n + r.stars, 0) / count) * 10) / 10 : 0 };
}
