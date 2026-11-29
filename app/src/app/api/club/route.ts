import { getAddress, isAddress } from "viem";
import { membershipOf, seatsTaken } from "@/server/clubs";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The seat the signed-in account holds in one club, if any. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const ownerRaw = q.get("owner") ?? "";
    if (!isAddress(ownerRaw)) throw new HttpError("Unknown club.", 404);
    const owner = getAddress(ownerRaw);
    const club = pageByWallet(owner)?.blocks.find((b) => b.id === q.get("block") && b.type === "club");
    if (!club || club.type !== "club") throw new HttpError("Unknown club.", 404);
    const s = await getSession();
    return {
      signedIn: !!s,
      owner: !!s && s.wallet.toLowerCase() === owner.toLowerCase(),
      membership: await membershipOf(s?.wallet ?? null, owner, club),
      taken: await seatsTaken(owner, club),
    };
  });
}
