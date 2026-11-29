import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { replyToReview, reviewsOf, writeReview } from "@/server/reviews";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function product(ownerRaw: string, blockId: string) {
  if (!isAddress(ownerRaw)) throw new HttpError("Unknown product.", 404);
  const owner = getAddress(ownerRaw);
  const p = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "product");
  if (!p || p.type !== "product") throw new HttpError("Unknown product.", 404);
  return { owner, p };
}

export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const { owner, p } = product(q.get("owner") ?? "", q.get("block") ?? "");
    return reviewsOf(owner, p.id, (await getSession())?.wallet ?? null);
  });
}

const body = z.union([
  z.object({ owner: z.string(), blockId: z.string(), stars: z.number().int().min(1).max(5), body: z.string().trim().max(600).default("") }),
  z.object({ blockId: z.string(), replyTo: z.string().max(80), reply: z.string().trim().max(300) }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Give one to five stars and up to 600 characters.");
    if ("replyTo" in b.data) {
      replyToReview(s.wallet, b.data.blockId, b.data.replyTo, b.data.reply);
      return { ok: true };
    }
    const { owner, p } = product(b.data.owner, b.data.blockId);
    await writeReview(s.wallet, owner, p, b.data.stars, b.data.body);
    return { ok: true };
  });
}
