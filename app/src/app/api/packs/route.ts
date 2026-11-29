import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { freeSlots } from "@/server/deals";
import { handle, HttpError } from "@/server/http";
import { bookWithCredit, cancelCreditBooking, creditBookingsFor, creditBookingsOf, creditsOf } from "@/server/packs";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function find(ownerRaw: string, blockId: string) {
  if (!isAddress(ownerRaw)) throw new HttpError("No such booking page.", 404);
  const owner = getAddress(ownerRaw);
  const b = pageByWallet(owner)?.blocks.find((x) => x.id === blockId && x.type === "booking" && !x.hidden);
  if (!b || b.type !== "booking") throw new HttpError("No such booking page.", 404);
  return { owner, b };
}

/** A viewer's package with one seller: sessions left, the times they hold, and the times still open. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const { owner, b } = find(q.get("owner") ?? "", q.get("block") ?? "");
    const s = await getSession();
    const isOwner = !!s && s.wallet.toLowerCase() === owner.toLowerCase();
    return {
      owner: isOwner,
      credits: s && !isOwner ? await creditsOf(s.wallet, owner, b) : null,
      mine: s && !isOwner ? creditBookingsOf(s.wallet, owner, b) : [],
      booked: isOwner ? creditBookingsFor(owner, b) : undefined,
      free: await freeSlots(owner, b),
    };
  });
}

const body = z.object({ action: z.enum(["book", "cancel"]), owner: z.string(), blockId: z.string(), slot: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/) });

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const d = body.safeParse(await req.json().catch(() => null));
    if (!d.success) throw new HttpError("Pick a time first.");
    const { owner, b } = find(d.data.owner, d.data.blockId);
    if (d.data.action === "book") await bookWithCredit(s.wallet, owner, b, d.data.slot);
    else cancelCreditBooking(s.wallet, owner, b, d.data.slot);
    return { ok: true };
  });
}
