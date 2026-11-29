import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { codesOf, deleteCode, priceWith, redeem, saveCode } from "@/server/codes";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** With `owner`, `block` and `code`: what that code makes the product cost. Without: the signed-in seller's codes. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const ownerRaw = q.get("owner");
    if (!ownerRaw) return { codes: codesOf((await requireSession()).wallet) };
    if (!isAddress(ownerRaw)) throw new HttpError("Unknown seller.", 404);
    const owner = getAddress(ownerRaw);
    const blockId = q.get("block") ?? "";
    const product = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "product");
    if (!product || product.type !== "product") throw new HttpError("Unknown product.", 404);
    const code = q.get("code") ?? "";
    const s = await getSession();
    // A signed-in buyer's code is bound to them now, so their payment is judged against the lower price.
    return s && q.get("bind") === "1" ? redeem(owner, blockId, product.price, code, s.wallet) : priceWith(owner, blockId, product.price, code);
  });
}

const body = z.object({
  code: z.string().max(40),
  percent: z.number().int().min(1).max(100),
  blockId: z.string().regex(/^[a-z0-9]{6,16}$/).or(z.literal("")).default(""),
  maxUses: z.number().int().min(0).max(100_000).default(0),
  days: z.number().int().min(0).max(3650).default(0),
});

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("A code needs a name and a discount from 1 to 100 percent.");
    saveCode(s.wallet, b.data);
    return { codes: codesOf(s.wallet) };
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    deleteCode(s.wallet, new URL(req.url).searchParams.get("code") ?? "");
    return { codes: codesOf(s.wallet) };
  });
}
