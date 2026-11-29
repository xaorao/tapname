import { getAddress, isAddress } from "viem";
import { campaignView } from "@/server/campaigns";
import { handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { pageByWallet } from "@/server/pages";
import { getSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A campaign's state as read from the chain: the goal, what is pledged, the outcome, and the viewer's own pledge. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const raw = q.get("owner") ?? "";
    if (!isAddress(raw)) throw new HttpError("Unknown campaign.", 404);
    const owner = getAddress(raw);
    const found = pageByWallet(owner)?.blocks.find((b) => b.id === q.get("block") && b.type === "campaign");
    const block = found?.type === "campaign" ? found : null;
    const s = await getSession();
    // A block the owner has just added may not be saved yet: that is "not started", not an error.
    if (!block) return { campaign: null, owner: !!s && s.wallet.toLowerCase() === owner.toLowerCase() };
    await syncReceipts(0).catch(() => undefined);
    return { campaign: await campaignView(owner, block, s?.wallet ?? null), owner: !!s && s.wallet.toLowerCase() === owner.toLowerCase() };
  });
}
