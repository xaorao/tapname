import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { startTrial } from "@/server/clubs";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";

/** Start the signed-in account's one free trial of a club. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = z.object({ owner: z.string(), blockId: z.string() }).safeParse(await req.json().catch(() => null));
    if (!b.success || !isAddress(b.data.owner)) throw new HttpError("Unknown club.", 404);
    const owner = getAddress(b.data.owner);
    const club = pageByWallet(owner)?.blocks.find((x) => x.id === b.data.blockId && x.type === "club" && !x.hidden);
    if (!club || club.type !== "club") throw new HttpError("Unknown club.", 404);
    return { membership: await startTrial(s.wallet, owner, club) };
  });
}
