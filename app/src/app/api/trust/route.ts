import { getAddress, isAddress } from "viem";
import { db } from "@/server/db";
import { handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { getSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Has the signed-in account paid this person before? Used to warn, never to block. */
export async function GET(req: Request) {
  return handle(async () => {
    const raw = new URL(req.url).searchParams.get("payee") ?? "";
    if (!isAddress(raw)) throw new HttpError("Unknown account.", 404);
    const s = await getSession();
    if (!s) return { signedIn: false, paidBefore: 0 };
    await syncReceipts().catch(() => undefined);
    const r = db().prepare("SELECT COUNT(*) AS n FROM receipts WHERE payer = ? AND payee = ?").get(s.wallet.toLowerCase(), getAddress(raw).toLowerCase()) as { n: number };
    return { signedIn: true, paidBefore: r.n };
  });
}
