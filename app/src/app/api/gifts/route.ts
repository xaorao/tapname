import { z } from "zod";
import { give, giftState } from "@/server/gifts";
import { handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether the signed-in account can give away what a receipt bought, and who it went to if they already did. */
export async function GET(req: Request) {
  return handle(async () => {
    const id = Number(new URL(req.url).searchParams.get("receipt"));
    if (!Number.isInteger(id) || id <= 0) throw new HttpError("No such receipt.", 404);
    await syncReceipts(0).catch(() => undefined);
    return giftState((await getSession())?.wallet ?? null, id);
  });
}

const body = z.object({ receiptId: z.number().int().positive(), to: z.string().trim().min(1).max(80) });

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Type the name of the person it is for.");
    return give(s.wallet, b.data.receiptId, b.data.to);
  });
}
