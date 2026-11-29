import { getAddress, isAddress } from "viem";
import { membershipOf } from "@/server/clubs";
import { HttpError } from "@/server/http";
import { lookup } from "@/server/profile";
import { preflight, publicJson } from "@/server/publicapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * Is an account a paid-up member of someone's clubs right now? For bots that open a Discord or Telegram group to
 * members. The answer is worked out from public receipts, so asking reveals nothing that is not already on the chain.
 */
export async function GET(req: Request) {
  return publicJson(async () => {
    const q = new URL(req.url).searchParams;
    const who = (q.get("payee") ?? "").trim();
    const account = q.get("account") ?? "";
    if (!isAddress(account, { strict: false })) throw new HttpError("Give the member's account as an address.", 400);
    if (!/^[a-zA-Z0-9.-]{1,70}$/.test(who)) throw new HttpError("Give the club owner as a name.", 400);
    let r = await lookup(who);
    if ("redirect" in r) r = await lookup(r.redirect.slice(1));
    if (!("profile" in r)) throw new HttpError("No such name.", 404);
    const { payee, page } = r.profile;
    const member = getAddress(account.toLowerCase());
    const seats = [];
    for (const club of page?.blocks ?? []) {
      if (club.type !== "club" || club.hidden) continue;
      const m = await membershipOf(member, payee, club);
      if (m) seats.push({ club: club.id, clubTitle: club.title, seat: m.tierName, seatIndex: m.tierIndex, until: m.until, trial: !!m.trial });
    }
    return { payee, account: member, member: seats.length > 0, seats };
  });
}
