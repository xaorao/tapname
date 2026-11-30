import { activityOf } from "@/server/activity";
import { handle } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everything that moved the signed-in account's money, newest first. `before` (seconds) reads the next page. */
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts().catch(() => undefined);
    const q = new URL(req.url).searchParams;
    const before = Number(q.get("before"));
    const limit = Number(q.get("limit"));
    return activityOf(s.wallet, { before: Number.isFinite(before) && before > 0 ? before : undefined, limit: Number.isFinite(limit) && limit > 0 ? limit : 30 });
  });
}
