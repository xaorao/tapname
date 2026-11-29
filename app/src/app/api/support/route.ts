import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { getSession } from "@/server/session";
import { badgesOf, supportOf } from "@/server/supporters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** With `owner`: the signed-in account's level and streak with that person. Without: everyone they support. */
export async function GET(req: Request) {
  return handle(async () => {
    const s = await getSession();
    const raw = new URL(req.url).searchParams.get("owner");
    if (!raw) return { badges: s ? await badgesOf(s.wallet) : [] };
    if (!isAddress(raw)) throw new HttpError("Unknown account.", 404);
    if (!s) return { support: null };
    await syncReceipts(0).catch(() => undefined);
    return { support: supportOf(s.wallet, getAddress(raw)) };
  });
}
