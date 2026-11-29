import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { type Address, getAddress, isAddress, isAddressEqual } from "viem";
import { type EventBlock, blockRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { pageByWallet } from "./pages";
import { redeemStamps } from "./stamps";

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

/** Accounts that paid the ticket price for this event through the checkout, earliest first. */
function paidGuests(owner: Address, e: EventBlock): string[] {
  const rows = db()
    .prepare("SELECT payer, MAX(usd_cents) AS cents, MIN(id) AS first FROM receipts WHERE payee = ? AND ref = ? AND source = ? GROUP BY payer ORDER BY first")
    .all(owner.toLowerCase(), blockRef(owner, e.id), ADDR.checkout.toLowerCase()) as { payer: string; cents: number }[];
  return rows.filter((r) => r.cents >= e.price * PRICE_TOLERANCE).map((r) => r.payer);
}

/** Everyone holding a ticket: those who paid for a paid event, those who said they are coming to a free one. */
export async function guestsOf(owner: Address, e: EventBlock): Promise<string[]> {
  await syncReceipts(0).catch(() => undefined);
  if (e.price > 0) return paidGuests(owner, e);
  return (db().prepare("SELECT guest FROM rsvps WHERE wallet = ? AND block_id = ? ORDER BY created_at").all(owner.toLowerCase(), e.id) as { guest: string }[]).map((r) => r.guest);
}

export async function hasTicket(viewer: Address | null, owner: Address, e: EventBlock): Promise<boolean> {
  if (!viewer) return false;
  return (await guestsOf(owner, e)).includes(viewer.toLowerCase());
}

/** Take a free ticket. Refused for a paid event, a full one, or one that has already started. */
export async function rsvp(guest: Address, owner: Address, e: EventBlock) {
  if (e.price > 0) throw new HttpError("This event needs a paid ticket.", 409);
  if (Date.parse(e.startsAt) / 1000 < now()) throw new HttpError("This event has already started.", 409);
  const guests = await guestsOf(owner, e);
  if (guests.includes(guest.toLowerCase())) return;
  if (e.capacity > 0 && guests.length >= e.capacity) throw new HttpError("This event is full.", 409);
  db().prepare("INSERT OR IGNORE INTO rsvps (wallet, block_id, guest, created_at) VALUES (?, ?, ?, ?)").run(owner.toLowerCase(), e.id, guest.toLowerCase(), now());
}

export function cancelRsvp(guest: Address, owner: Address, e: EventBlock) {
  db().prepare("DELETE FROM rsvps WHERE wallet = ? AND block_id = ? AND guest = ?").run(owner.toLowerCase(), e.id, guest.toLowerCase());
}

const mac = (payload: string) => createHmac("sha256", env.sessionSecret()).update(`ticket:${payload}`).digest("base64url").slice(0, 22);

/** The code inside a ticket's QR. It names the event and the guest and carries our signature, so it cannot be made up. */
export function ticketCode(owner: Address, blockId: string, guest: Address): string {
  const payload = `${owner.toLowerCase()}.${blockId}.${guest.toLowerCase()}`;
  return `${payload}.${mac(payload)}`;
}

export type CheckIn = { ok: boolean; guest: string; message: string; already?: boolean; reward?: boolean };

/**
 * The organiser checks a guest in from their ticket code. The code must be genuine, for one of the organiser's
 * own events, and the guest must still hold a ticket. A second scan of the same ticket says so.
 */
export async function checkIn(organiser: Address, code: string): Promise<CheckIn> {
  if (code.trim().startsWith("stamp.")) return redeemStamps(organiser, code.trim());
  const parts = code.trim().split(".");
  if (parts.length !== 4) throw new HttpError("That is not a ticket code.");
  const [owner, blockId, guest, sig] = parts;
  const expected = Buffer.from(mac(`${owner}.${blockId}.${guest}`));
  const given = Buffer.from(sig);
  if (!isAddress(owner) || !isAddress(guest) || expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw new HttpError("That ticket code is not genuine.", 403);
  }
  if (!isAddressEqual(getAddress(owner), organiser)) throw new HttpError("That ticket is for someone else's event.", 403);
  const e = pageByWallet(organiser)?.blocks.find((b) => b.id === blockId && b.type === "event");
  if (!e || e.type !== "event") throw new HttpError("That event is no longer on your page.", 404);
  const who = labelFor(guest);
  if (!(await hasTicket(getAddress(guest), organiser, e))) return { ok: false, guest: who, message: "This person no longer holds a ticket." };
  const before = db().prepare("SELECT at FROM checkins WHERE wallet = ? AND block_id = ? AND guest = ?").get(organiser.toLowerCase(), blockId, guest) as { at: number } | undefined;
  if (before) return { ok: false, guest: who, already: true, message: `Already checked in ${Math.max(1, Math.round((now() - before.at) / 60))} minutes ago.` };
  db().prepare("INSERT INTO checkins (wallet, block_id, guest, at) VALUES (?, ?, ?, ?)").run(organiser.toLowerCase(), blockId, guest, now());
  return { ok: true, guest: who, message: `Welcome, ${who}. Checked in to ${e.title}.` };
}

export type Guest = { who: string; checkedIn: boolean };

export async function guestList(owner: Address, e: EventBlock): Promise<Guest[]> {
  const inside = new Set((db().prepare("SELECT guest FROM checkins WHERE wallet = ? AND block_id = ?").all(owner.toLowerCase(), e.id) as { guest: string }[]).map((r) => r.guest));
  return (await guestsOf(owner, e)).map((g) => ({ who: labelFor(g), checkedIn: inside.has(g) }));
}
