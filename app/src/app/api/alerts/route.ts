import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { publicWallOf, syncReceipts } from "@/server/indexer";
import { labelFor } from "@/server/labels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Payments to an account after a given receipt number, as the public wall shows them: private and hidden notes
 * are left out and unnamed payers stay unnamed. Used by the stream overlay, which has no sign-in.
 */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const raw = q.get("owner") ?? "";
    if (!isAddress(raw)) throw new HttpError("Unknown account.", 404);
    const after = Number(q.get("after") ?? "0");
    await syncReceipts().catch(() => undefined);
    const rows = publicWallOf(getAddress(raw), 10);
    const latest = rows[0]?.id ?? 0;
    return {
      latest,
      alerts: rows
        .filter((r) => Number.isFinite(after) && r.id > after)
        .reverse()
        .map((r) => ({ id: r.id, who: r.anonymous ? "Someone kind" : labelFor(r.payer), cents: r.usd_cents, body: r.body })),
    };
  });
}
