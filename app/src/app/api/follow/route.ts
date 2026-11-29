import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { feedOf, follow, followerCount, followingOf, isFollowing, unfollow } from "@/server/follows";
import { handle, HttpError } from "@/server/http";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** With `owner`: whether the signed-in account follows them, and how many do. Without: the account's feed. */
export async function GET(req: Request) {
  return handle(async () => {
    const raw = new URL(req.url).searchParams.get("owner");
    const s = await getSession();
    if (raw) {
      if (!isAddress(raw)) throw new HttpError("Unknown account.", 404);
      const owner = getAddress(raw);
      return { following: isFollowing(s?.wallet ?? null, owner), followers: followerCount(owner), self: !!s && s.wallet.toLowerCase() === owner.toLowerCase() };
    }
    if (!s) throw new HttpError("Please sign in first.", 401);
    return { feed: feedOf(s.wallet), following: followingOf(s.wallet) };
  });
}

const body = z.object({ owner: z.string(), follow: z.boolean() });

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success || !isAddress(b.data.owner)) throw new HttpError("That could not be done.");
    const owner = getAddress(b.data.owner);
    if (b.data.follow) follow(s.wallet, owner);
    else unfollow(s.wallet, owner);
    return { following: b.data.follow, followers: followerCount(owner) };
  });
}
