import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession } from "@/server/session";
import { cardOf } from "@/server/stamps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in account's stamp card with one seller. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const raw = q.get("owner") ?? "";
    if (!isAddress(raw)) throw new HttpError("Unknown card.", 404);
    const owner = getAddress(raw);
    const block = pageByWallet(owner)?.blocks.find((b) => b.id === q.get("block") && b.type === "stamps");
    if (!block || block.type !== "stamps") throw new HttpError("Unknown card.", 404);
    const s = await getSession();
    if (!s || s.wallet.toLowerCase() === owner.toLowerCase()) return { card: null, owner: !!s };
    return { card: await cardOf(owner, block, s.wallet), owner: false };
  });
}
