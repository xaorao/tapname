import { z } from "zod";
import { answerDeal, myDeals } from "@/server/deals";
import { handle, HttpError } from "@/server/http";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in account's escrow deals, as a buyer and as a seller. */
export async function GET() {
  return handle(async () => myDeals((await requireSession()).wallet));
}

const body = z.object({ dealId: z.number().int().positive(), answer: z.string().trim().min(1).max(8000), fileId: z.string().regex(/^[0-9a-f]{32}$/).optional() });

/** The seller answers a paid question. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Write an answer of up to 8,000 characters.");
    await answerDeal(s.wallet, b.data.dealId, b.data.answer, b.data.fileId);
    return { ok: true };
  });
}
