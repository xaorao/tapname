import "server-only";
import { randomBytes } from "node:crypto";
import type { Address } from "viem";
import { db, now } from "./db";
import { HttpError } from "./http";

export type MoneyRequest = {
  id: string;
  wallet: Address;
  cents: number;
  note: string;
  status: "open" | "paid" | "cancelled" | "declined";
  receiptId: number | null;
  createdAt: number;
};

type Row = { id: string; wallet: string; cents: number; note: string; status: string; receipt_id: number | null; created_at: number };

const toRequest = (r: Row): MoneyRequest => ({
  id: r.id,
  wallet: r.wallet as Address,
  cents: r.cents,
  note: r.note,
  status: r.status as MoneyRequest["status"],
  receiptId: r.receipt_id,
  createdAt: r.created_at,
});

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** A request for money: a link the asker sends. It is marked paid by the chain, when a payment for it lands. */
export function createRequest(wallet: Address, cents: number, note: string): MoneyRequest {
  const open = db().prepare("SELECT COUNT(*) AS n FROM requests WHERE wallet = ? AND status = 'open'").get(wallet.toLowerCase()) as { n: number };
  if (open.n >= 50) throw new HttpError("You have 50 open requests. Cancel some before making more.", 429);
  const id = Array.from(randomBytes(10), (b) => ALPHABET[b % ALPHABET.length]).join("");
  db().prepare("INSERT INTO requests (id, wallet, cents, note, created_at) VALUES (?, ?, ?, ?, ?)").run(id, wallet.toLowerCase(), cents, note, now());
  return requestById(id)!;
}

export function requestById(id: string): MoneyRequest | null {
  const r = db().prepare("SELECT * FROM requests WHERE id = ?").get(id) as Row | undefined;
  return r ? toRequest(r) : null;
}

export function requestsOf(wallet: Address, limit = 20): MoneyRequest[] {
  return (db().prepare("SELECT * FROM requests WHERE wallet = ? ORDER BY created_at DESC LIMIT ?").all(wallet.toLowerCase(), limit) as Row[]).map(toRequest);
}

/**
 * The person asked says no. Anyone holding the link may, as anyone holding it may pay it: the link is the request.
 * The asker sees it as declined; a payment that still lands afterwards marks it paid.
 */
export function declineRequest(id: string) {
  const r = db().prepare("UPDATE requests SET status = 'declined' WHERE id = ? AND status = 'open'").run(id);
  if (r.changes !== 1) throw new HttpError("This request is no longer open.", 409);
}

export function cancelRequest(wallet: Address, id: string) {
  const r = db().prepare("UPDATE requests SET status = 'cancelled' WHERE id = ? AND wallet = ? AND status = 'open'").run(id, wallet.toLowerCase());
  if (r.changes !== 1) throw new HttpError("That request is not open, or is not yours.", 409);
}
