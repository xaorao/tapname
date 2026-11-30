import "server-only";
import { type Address, decodeFunctionData, getAddress, type Hex, isAddressEqual } from "viem";
import { escrowAbi } from "@/lib/abi";
import { slotRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import type { Call } from "@/lib/userop";
import { db, now } from "./db";
import { HttpError } from "./http";
import { pageByWallet } from "./pages";

/** How long a time is held for the person about to pay for it, from the moment we agree to pay their network fee. */
const HOLD = 300;
export const TAKEN = "That time was just taken by someone else, so nothing was paid. Please pick another time.";

/**
 * One booking time, one booking. The escrow contract takes any number of payments, so the rule is kept here, where
 * every passkey payment passes before it is signed: a time already booked, or held for someone else who is paying for
 * it right now, is refused before any money can move. The hold lasts a few minutes and then lapses by itself.
 */
export function holdSlots(sender: Address, calls: Call[]) {
  const d = db();
  for (const c of calls) {
    if (!isAddressEqual(c.target, ADDR.escrow)) continue;
    let seller: Address, ref: Hex;
    try {
      const x = decodeFunctionData({ abi: escrowAbi, data: c.data });
      if (x.functionName !== "open") continue;
      [seller, ref] = x.args as unknown as [Address, Hex];
    } catch {
      continue;
    }
    const slot = bookingSlotFor(getAddress(seller), ref);
    if (!slot) continue;
    const r = ref.toLowerCase();
    const booked = d.prepare("SELECT 1 FROM deals WHERE seller = ? AND ref = ? AND state != 'refunded'").get(seller.toLowerCase(), r);
    const byPack = d.prepare("SELECT 1 FROM pack_bookings WHERE wallet = ? AND block_id = ? AND slot = ?").get(seller.toLowerCase(), slot.blockId, slot.slot);
    if (booked || byPack) throw new HttpError(TAKEN, 409);
    const held = d.prepare("SELECT sender, until FROM slot_holds WHERE ref = ?").get(r) as { sender: string; until: number } | undefined;
    if (held && held.until > now() && held.sender !== sender.toLowerCase()) throw new HttpError(TAKEN, 409);
    d.prepare("INSERT INTO slot_holds (ref, sender, until) VALUES (?, ?, ?) ON CONFLICT(ref) DO UPDATE SET sender = excluded.sender, until = excluded.until").run(r, sender.toLowerCase(), now() + HOLD);
  }
}

/** The booking time a reference stands for on the seller's page, if it is one. */
function bookingSlotFor(seller: Address, ref: Hex): { blockId: string; slot: string } | null {
  const page = pageByWallet(seller);
  for (const b of page?.blocks ?? []) {
    if (b.type !== "booking") continue;
    for (const s of b.slots) if (slotRef(seller, b.id, s).toLowerCase() === ref.toLowerCase()) return { blockId: b.id, slot: s };
  }
  return null;
}
