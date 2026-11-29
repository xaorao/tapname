import "server-only";
import type { Address } from "viem";
import { db, now } from "./db";
import { HttpError } from "./http";

export type Order = {
  receiptId: number;
  wallet: string;
  blockId: string;
  buyer: string;
  name: string;
  address: string;
  country: string;
  contact: string;
  shipped: boolean;
  tracking: string;
  createdAt: number;
};

type Row = { receipt_id: number; wallet: string; block_id: string; buyer: string; name: string; address: string; country: string; contact: string; shipped: number; tracking: string; created_at: number };

const toOrder = (r: Row): Order => ({
  receiptId: r.receipt_id,
  wallet: r.wallet,
  blockId: r.block_id,
  buyer: r.buyer,
  name: r.name,
  address: r.address,
  country: r.country,
  contact: r.contact,
  shipped: r.shipped === 1,
  tracking: r.tracking,
  createdAt: r.created_at,
});

/**
 * Where to send a parcel. Written by the buyer after paying and readable only by the buyer and the seller.
 * It is the one piece of personal information the product stores, and only for things that must be posted.
 */
export function placeOrder(o: { receiptId: number; owner: Address; blockId: string; buyer: Address; name: string; address: string; country: string; contact: string }) {
  db()
    .prepare(
      `INSERT INTO orders (receipt_id, wallet, block_id, buyer, name, address, country, contact, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(receipt_id) DO UPDATE SET name = excluded.name, address = excluded.address, country = excluded.country, contact = excluded.contact WHERE shipped = 0`,
    )
    .run(o.receiptId, o.owner.toLowerCase(), o.blockId, o.buyer.toLowerCase(), o.name, o.address, o.country, o.contact, now());
}

export function orderFor(owner: Address, blockId: string, buyer: Address): Order | null {
  const r = db().prepare("SELECT * FROM orders WHERE wallet = ? AND block_id = ? AND buyer = ? ORDER BY receipt_id DESC").get(owner.toLowerCase(), blockId, buyer.toLowerCase()) as Row | undefined;
  return r ? toOrder(r) : null;
}

export function ordersOf(owner: Address): Order[] {
  return (db().prepare("SELECT * FROM orders WHERE wallet = ? ORDER BY shipped ASC, created_at DESC LIMIT 500").all(owner.toLowerCase()) as Row[]).map(toOrder);
}

export function markShipped(owner: Address, receiptId: number, tracking: string) {
  const r = db().prepare("UPDATE orders SET shipped = 1, tracking = ? WHERE receipt_id = ? AND wallet = ?").run(tracking, receiptId, owner.toLowerCase());
  if (r.changes !== 1) throw new HttpError("That order is not yours.", 403);
}
