import { handle } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { slugOf } from "@/server/labels";
import { libraryOf } from "@/server/products";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the signed-in account has bought. Opening an item still checks the chain. */
export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts().catch(() => undefined);
    return { items: libraryOf(s.wallet, slugOf) };
  });
}
