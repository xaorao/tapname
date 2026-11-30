import "server-only";
import type { Address } from "viem";
import { type BookingBlock, packRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { db, now } from "./db";
import { freeSlots } from "./deals";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { plural } from "@/lib/format";

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

export type Credits = { bought: number; used: number; left: number };

/**
 * Sessions a buyer holds from packages: each receipt for the package, worth its price, adds its sessions;
 * each session booked and not cancelled uses one. The count comes from receipts, so it cannot be topped up by hand.
 */
export async function creditsOf(buyer: Address, owner: Address, b: BookingBlock): Promise<Credits> {
  if (b.packSessions < 2) return { bought: 0, used: 0, left: 0 };
  await syncReceipts(0).catch(() => undefined);
  const packs = (
    db()
      .prepare("SELECT COUNT(*) AS n FROM receipts WHERE payer = ? AND payee = ? AND ref = ? AND source = ? AND usd_cents >= ?")
      .get(buyer.toLowerCase(), owner.toLowerCase(), packRef(owner, b.id), ADDR.checkout.toLowerCase(), Math.ceil(b.packPrice * PRICE_TOLERANCE)) as { n: number }
  ).n;
  const used = (db().prepare("SELECT COUNT(*) AS n FROM pack_bookings WHERE wallet = ? AND block_id = ? AND buyer = ?").get(owner.toLowerCase(), b.id, buyer.toLowerCase()) as { n: number }).n;
  const bought = packs * b.packSessions;
  return { bought, used, left: Math.max(0, bought - used) };
}

/** Uses one session of a package to take a time. The time must be open and the buyer must have a session left. */
export async function bookWithCredit(buyer: Address, owner: Address, b: BookingBlock, slot: string) {
  if (buyer.toLowerCase() === owner.toLowerCase()) throw new HttpError("That is your own booking page.", 409);
  if (!(await freeSlots(owner, b)).includes(slot)) throw new HttpError("That time is no longer open.", 409);
  if ((await creditsOf(buyer, owner, b)).left < 1) throw new HttpError("You have no sessions left. Buy a package or pay for this one.", 409);
  // The slot is the key, so two people can never hold the same time through packages.
  const r = db().prepare("INSERT OR IGNORE INTO pack_bookings (wallet, block_id, slot, buyer, created_at) VALUES (?, ?, ?, ?, ?)").run(owner.toLowerCase(), b.id, slot, buyer.toLowerCase(), now());
  if (r.changes !== 1) throw new HttpError("That time is no longer open.", 409);
}

/** The buyer gives a time back, until the block's cancel window closes. The session returns to their package. */
export function cancelCreditBooking(buyer: Address, owner: Address, b: BookingBlock, slot: string) {
  if (Date.parse(slot) / 1000 - b.cancelHours * 3600 <= now()) throw new HttpError(`It is too close to the start to cancel. Cancelling closes ${b.cancelHours === 0 ? "at the start" : `${plural(b.cancelHours, "hour")} before`}.`, 409);
  const r = db().prepare("DELETE FROM pack_bookings WHERE wallet = ? AND block_id = ? AND slot = ? AND buyer = ?").run(owner.toLowerCase(), b.id, slot, buyer.toLowerCase());
  if (r.changes !== 1) throw new HttpError("That booking is not yours.", 404);
}

/** Times a buyer holds through packages, soonest first. */
export function creditBookingsOf(buyer: Address, owner: Address, b: BookingBlock): string[] {
  return (db().prepare("SELECT slot FROM pack_bookings WHERE wallet = ? AND block_id = ? AND buyer = ? ORDER BY slot").all(owner.toLowerCase(), b.id, buyer.toLowerCase()) as { slot: string }[]).map((r) => r.slot);
}

/** For the owner: every time taken through a package, and by whom. */
export function creditBookingsFor(owner: Address, b: BookingBlock): { slot: string; who: string }[] {
  return (db().prepare("SELECT slot, buyer FROM pack_bookings WHERE wallet = ? AND block_id = ? ORDER BY slot").all(owner.toLowerCase(), b.id) as { slot: string; buyer: string }[]).map((r) => ({ slot: r.slot, who: labelFor(r.buyer) }));
}
