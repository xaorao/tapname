import { handle } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { requireSession } from "@/server/session";
import { streamsOf } from "@/server/streams";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The streams the signed-in account sends and receives. */
export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts(0).catch(() => undefined);
    return { streams: streamsOf(s.wallet) };
  });
}
