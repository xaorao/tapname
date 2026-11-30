import "server-only";
import { type Address, decodeFunctionData, getAddress, type Hex, isAddressEqual } from "viem";
import { checkoutAbi, escrowAbi } from "@/lib/abi";
import { blockRef, slotRef, tierRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import type { Call } from "@/lib/userop";
import { seatsTaken } from "./clubs";
import { db, now } from "./db";
import { guestsOf } from "./events";
import { HttpError } from "./http";
import { pageByWallet } from "./pages";
import { buyersOf } from "./products";

/** How long a place is held for the person about to pay for it, from the moment we agree to pay their network fee. */
const HOLD = 300;
export const TAKEN = "That time was just taken by someone else, so nothing was paid. Please pick another time.";
const WORDS = {
  slot: TAKEN,
  seat: "That seat was just taken by someone else, so nothing was paid.",
  ticket: "The last place was just taken by someone else, so nothing was paid.",
  product: "The last one was just sold to someone else, so nothing was paid.",
} as const;

type Limited = { kind: keyof typeof WORDS; ref: string; capacity: number; taken: number; mine: boolean };

/**
 * Places that run out: a booking time, a club seat, an event's places, a product's copies. The contracts take any
 * number of payments, so the limit is kept here, where every passkey payment passes before it is signed. Someone
 * starting to pay holds a place for a few minutes; once every place is either taken or held for someone else, the
 * next person is refused before any money can move. Holds lapse by themselves.
 */
export async function holdSlots(sender: Address, calls: Call[]) {
  const d = db();
  const me = sender.toLowerCase();
  for (const c of calls) {
    const found = await limitedFor(me, c);
    if (!found) continue;
    if (found.mine) continue; // someone already holding the place, adding a month or buying again
    // others holding it right now, leaving out anyone whose payment has already landed (they are counted as taken)
    const others = (d.prepare("SELECT sender FROM holds WHERE ref = ? AND sender != ? AND until > ?").all(found.ref, me, now()) as { sender: string }[])
      .filter(({ sender: s }) => !d.prepare("SELECT 1 FROM receipts WHERE payer = ? AND ref = ? UNION SELECT 1 FROM deals WHERE buyer = ? AND ref = ?").get(s, found.ref, s, found.ref)).length;
    if (found.taken + others >= found.capacity) throw new HttpError(WORDS[found.kind], 409);
    d.prepare("INSERT INTO holds (ref, sender, until) VALUES (?, ?, ?) ON CONFLICT(ref, sender) DO UPDATE SET until = excluded.until").run(found.ref, me, now() + HOLD);
  }
}

async function limitedFor(me: string, c: Call): Promise<Limited | null> {
  let payee: Address, ref: Hex;
  try {
    if (isAddressEqual(c.target, ADDR.escrow)) {
      const x = decodeFunctionData({ abi: escrowAbi, data: c.data });
      if (x.functionName !== "open") return null;
      [payee, ref] = x.args as unknown as [Address, Hex];
    } else if (isAddressEqual(c.target, ADDR.checkout)) {
      const x = decodeFunctionData({ abi: checkoutAbi, data: c.data });
      if (!["payNative", "payQusdc", "paySwap"].includes(x.functionName)) return null;
      const p = (x.args as unknown as [{ payee: Address; ref: Hex }])[0];
      [payee, ref] = [p.payee, p.ref];
    } else return null;
  } catch {
    return null;
  }
  payee = getAddress(payee);
  const r = ref.toLowerCase();
  const d = db();
  for (const b of pageByWallet(payee)?.blocks ?? []) {
    if (b.type === "booking") {
      for (const s of b.slots) {
        if (slotRef(payee, b.id, s).toLowerCase() !== r) continue;
        const booked = d.prepare("SELECT COUNT(*) AS n FROM deals WHERE seller = ? AND ref = ? AND state != 'refunded'").get(payee.toLowerCase(), r) as { n: number };
        const byPack = d.prepare("SELECT COUNT(*) AS n FROM pack_bookings WHERE wallet = ? AND block_id = ? AND slot = ?").get(payee.toLowerCase(), b.id, s) as { n: number };
        return { kind: "slot", ref: r, capacity: 1, taken: booked.n + byPack.n, mine: false };
      }
    }
    if (b.type === "club") {
      for (const t of b.tiers) {
        if (t.limit <= 0 || tierRef(payee, b.id, t.id).toLowerCase() !== r) continue;
        const paid = !!d.prepare("SELECT 1 FROM receipts WHERE payer = ? AND payee = ? AND ref = ?").get(me, payee.toLowerCase(), r);
        return { kind: "seat", ref: r, capacity: t.limit, taken: (await seatsTaken(payee, b))[t.id] ?? 0, mine: paid };
      }
    }
    if (b.type === "event" && b.capacity > 0 && blockRef(payee, b.id).toLowerCase() === r) {
      const guests = await guestsOf(payee, b);
      return { kind: "ticket", ref: r, capacity: b.capacity, taken: guests.length, mine: guests.includes(me) };
    }
    if (b.type === "product" && b.limit > 0 && blockRef(payee, b.id).toLowerCase() === r) {
      const bought = !!d.prepare("SELECT 1 FROM receipts WHERE payer = ? AND payee = ? AND ref = ?").get(me, payee.toLowerCase(), r);
      return { kind: "product", ref: r, capacity: b.limit, taken: buyersOf(payee, b.id), mine: bought };
    }
  }
  return null;
}
