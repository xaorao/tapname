import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { cancelRsvp, checkIn, guestList, guestsOf, hasTicket, rsvp, ticketCode } from "@/server/events";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function find(ownerRaw: string, blockId: string) {
  if (!isAddress(ownerRaw)) throw new HttpError("Unknown event.", 404);
  const owner = getAddress(ownerRaw);
  const e = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "event");
  if (!e || e.type !== "event") throw new HttpError("Unknown event.", 404);
  return { owner, e };
}

/** An event as the signed-in account sees it: how many are coming, whether they hold a ticket, and their code. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const { owner, e } = find(q.get("owner") ?? "", q.get("block") ?? "");
    const s = await getSession();
    const going = (await guestsOf(owner, e)).length;
    const mine = await hasTicket(s?.wallet ?? null, owner, e);
    const isOwner = !!s && s.wallet.toLowerCase() === owner.toLowerCase();
    return {
      going,
      full: e.capacity > 0 && going >= e.capacity,
      ticket: mine && s ? ticketCode(owner, e.id, s.wallet) : null,
      owner: isOwner,
      guests: isOwner ? await guestList(owner, e) : undefined,
    };
  });
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rsvp"), owner: z.string(), blockId: z.string() }),
  z.object({ action: z.literal("cancel"), owner: z.string(), blockId: z.string() }),
  z.object({ action: z.literal("checkin"), code: z.string().max(400) }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("That could not be done.");
    if (b.data.action === "checkin") return checkIn(s.wallet, b.data.code);
    const { owner, e } = find(b.data.owner, b.data.blockId);
    if (b.data.action === "rsvp") await rsvp(s.wallet, owner, e);
    else cancelRsvp(s.wallet, owner, e);
    return { ok: true };
  });
}
