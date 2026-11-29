import "server-only";
import type { Address } from "viem";
import { db, now } from "./db";
import { HttpError } from "./http";
import { pageByWallet } from "./pages";

export type Code = { code: string; percent: number; blockId: string; maxUses: number; endsAt: number; used: number };

const clean = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

/** A seller's discount codes, with how many times each has been used by a paying buyer. */
export function codesOf(owner: Address): Code[] {
  const rows = db().prepare("SELECT code, percent, block_id, max_uses, ends_at FROM codes WHERE wallet = ? ORDER BY created_at DESC").all(owner.toLowerCase()) as {
    code: string;
    percent: number;
    block_id: string;
    max_uses: number;
    ends_at: number;
  }[];
  return rows.map((r) => ({ code: r.code, percent: r.percent, blockId: r.block_id, maxUses: r.max_uses, endsAt: r.ends_at, used: usedCount(owner, r.code) }));
}

function usedCount(owner: Address, code: string): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM redemptions WHERE wallet = ? AND code = ? AND used = 1").get(owner.toLowerCase(), code) as { n: number }).n;
}

export function saveCode(owner: Address, c: { code: string; percent: number; blockId: string; maxUses: number; days: number }) {
  const code = clean(c.code);
  if (code.length < 3 || code.length > 24) throw new HttpError("A code needs 3 to 24 letters or numbers.");
  if (c.blockId && !pageByWallet(owner)?.blocks.some((b) => b.id === c.blockId && b.type === "product")) throw new HttpError("That product is not on your page.", 404);
  db()
    .prepare(
      `INSERT INTO codes (wallet, code, percent, block_id, max_uses, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(wallet, code) DO UPDATE SET percent = excluded.percent, block_id = excluded.block_id, max_uses = excluded.max_uses, ends_at = excluded.ends_at`,
    )
    .run(owner.toLowerCase(), code, c.percent, c.blockId, c.maxUses, c.days > 0 ? now() + c.days * 86400 : 0, now());
}

export function deleteCode(owner: Address, code: string) {
  db().prepare("DELETE FROM codes WHERE wallet = ? AND code = ?").run(owner.toLowerCase(), clean(code));
}

/**
 * What a code makes a product cost, or a plain reason it does not apply. The price never goes below 50 cents,
 * the least the checkout screens accept.
 */
export function priceWith(owner: Address, blockId: string, price: number, raw: string): { cents: number; percent: number; code: string } {
  const code = clean(raw);
  const r = db().prepare("SELECT percent, block_id, max_uses, ends_at FROM codes WHERE wallet = ? AND code = ?").get(owner.toLowerCase(), code) as
    | { percent: number; block_id: string; max_uses: number; ends_at: number }
    | undefined;
  if (!r) throw new HttpError("That code is not known for this seller.", 404);
  if (r.block_id && r.block_id !== blockId) throw new HttpError("That code is for a different product.", 409);
  if (r.ends_at && r.ends_at < now()) throw new HttpError("That code has ended.", 410);
  if (r.max_uses && usedCount(owner, code) >= r.max_uses) throw new HttpError("That code has been used up.", 410);
  return { cents: Math.max(50, Math.round((price * (100 - r.percent)) / 100)), percent: r.percent, code };
}

/** Binds a code to a buyer for one product, so that buyer's payment is judged against the discounted price. */
export function redeem(owner: Address, blockId: string, price: number, raw: string, buyer: Address) {
  const p = priceWith(owner, blockId, price, raw);
  db()
    .prepare(
      `INSERT INTO redemptions (wallet, code, block_id, buyer, cents, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(wallet, block_id, buyer) DO UPDATE SET code = excluded.code, cents = excluded.cents, created_at = excluded.created_at WHERE used = 0`,
    )
    .run(owner.toLowerCase(), p.code, blockId, buyer.toLowerCase(), p.cents, now());
  return p;
}
