import "server-only";
import { type Address, getAddress, isAddress } from "viem";
import { blockRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { db, now } from "./db";
import { HttpError } from "./http";
import { receiptRow, syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { pageByWallet } from "./pages";
import { lookup } from "./profile";

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

/** What a receipt bought, if it is something that can be given away: a product or a course, paid for in full. */
function giftable(receiptId: number) {
  const r = receiptRow(receiptId);
  if (!r || r.source !== ADDR.checkout.toLowerCase()) return null;
  const owner = getAddress(r.payee);
  const block = pageByWallet(owner)?.blocks.find((b) => (b.type === "product" || b.type === "course") && blockRef(owner, b.id) === r.ref);
  if (!block || (block.type !== "product" && block.type !== "course")) return null;
  if (r.usd_cents < block.price * PRICE_TOLERANCE) return null;
  return { r, owner, block };
}

export type GiftState = { giftable: boolean; mine: boolean; givenTo: string | null; title: string | null };

export function giftState(viewer: Address | null, receiptId: number): GiftState {
  const g = giftable(receiptId);
  const row = db().prepare("SELECT recipient FROM gifts WHERE receipt_id = ?").get(receiptId) as { recipient: string } | undefined;
  const mine = !!g && !!viewer && g.r.payer === viewer.toLowerCase();
  // Who a gift went to is shown only to the person who gave it.
  return { giftable: !!g && mine && !row, mine, givenTo: mine && row ? labelFor(row.recipient) : null, title: g?.block.title ?? null };
}

/**
 * Gives what a receipt bought to someone else. Only the payer of that receipt can, only once, and it cannot be
 * taken back: from then on the receipt opens the product or course for the receiver and no longer for the giver.
 */
export async function give(giver: Address, receiptId: number, to: string): Promise<{ to: string }> {
  await syncReceipts(0).catch(() => undefined);
  const g = giftable(receiptId);
  if (!g || g.r.payer !== giver.toLowerCase()) throw new HttpError("That is not a purchase of yours that can be given.", 404);
  let recipient: Address;
  const raw = to.trim();
  if (isAddress(raw, { strict: false })) recipient = getAddress(raw.toLowerCase());
  else {
    if (!/^[a-zA-Z0-9.-]{1,70}$/.test(raw)) throw new HttpError("Type the name of the person it is for.");
    let r = await lookup(raw);
    if ("redirect" in r) r = await lookup(r.redirect.slice(1));
    if (!("profile" in r)) throw new HttpError(`Nobody is called ${raw}.`, 404);
    recipient = r.profile.payee;
  }
  if (recipient.toLowerCase() === giver.toLowerCase()) throw new HttpError("That is you. It is already yours.", 409);
  if (recipient.toLowerCase() === g.owner.toLowerCase()) throw new HttpError("That is the seller. They have it already.", 409);
  // The receipt is the key, so the same purchase can never be given twice.
  const done = db().prepare("INSERT OR IGNORE INTO gifts (receipt_id, wallet, block_id, giver, recipient, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(receiptId, g.owner.toLowerCase(), g.block.id, giver.toLowerCase(), recipient.toLowerCase(), now());
  if (done.changes !== 1) throw new HttpError("This purchase has already been given to someone.", 409);
  return { to: labelFor(recipient) };
}

/** A purchase that was given to `viewer` for this block, if any: the receipt behind it and when it was given. */
export function giftFor(viewer: Address, owner: Address, blockId: string): { receiptId: number; at: number } | null {
  const row = db().prepare("SELECT receipt_id, created_at FROM gifts WHERE wallet = ? AND block_id = ? AND recipient = ? ORDER BY created_at LIMIT 1").get(owner.toLowerCase(), blockId, viewer.toLowerCase()) as
    | { receipt_id: number; created_at: number }
    | undefined;
  if (!row) return null;
  // Checked again on every use: the receipt behind a gift must still be a full payment for this block.
  const g = giftable(row.receipt_id);
  return g && g.block.id === blockId && g.owner.toLowerCase() === owner.toLowerCase() ? { receiptId: row.receipt_id, at: row.created_at } : null;
}
