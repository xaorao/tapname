import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { markShipped, orderFor, ordersOf, placeOrder } from "@/server/orders";
import { pageByWallet } from "@/server/pages";
import { accessTo } from "@/server/products";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** With `owner` and `block`: the signed-in buyer's own order. Without: the signed-in seller's orders. */
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const q = new URL(req.url).searchParams;
    const ownerRaw = q.get("owner");
    if (!ownerRaw) {
      const titles = new Map((pageByWallet(s.wallet)?.blocks ?? []).map((b) => [b.id, b.title]));
      return { orders: ordersOf(s.wallet).map((o) => ({ ...o, title: titles.get(o.blockId) ?? "A product no longer listed" })) };
    }
    if (!isAddress(ownerRaw)) throw new HttpError("Unknown seller.", 404);
    return { order: orderFor(getAddress(ownerRaw), q.get("block") ?? "", s.wallet) };
  });
}

const place = z.object({
  owner: z.string(),
  blockId: z.string().regex(/^[a-z0-9]{6,16}$/),
  name: z.string().trim().min(2).max(80),
  address: z.string().trim().min(8).max(400),
  country: z.string().trim().min(2).max(60),
  contact: z.string().trim().max(120).default(""),
});

/** The buyer says where to send it. Accepted only from an account the chain shows paid for this product. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = place.safeParse(await req.json().catch(() => null));
    if (!b.success || !isAddress(b.data.owner)) throw new HttpError("Fill in a name, a full address and a country.");
    const owner = getAddress(b.data.owner);
    const product = pageByWallet(owner)?.blocks.find((x) => x.id === b.data.blockId && x.type === "product");
    if (!product || product.type !== "product" || product.gives !== "parcel") throw new HttpError("Unknown product.", 404);
    const access = await accessTo(s.wallet, owner, product);
    if (!access.allowed || access.why !== "bought" || !access.receiptId) throw new HttpError("Only someone who bought this can give a delivery address.", 403);
    placeOrder({ receiptId: access.receiptId, owner, blockId: product.id, buyer: s.wallet, name: b.data.name, address: b.data.address, country: b.data.country, contact: b.data.contact });
    return { order: orderFor(owner, product.id, s.wallet) };
  });
}

const ship = z.object({ receiptId: z.number().int().positive(), tracking: z.string().trim().max(120).default("") });

export async function PATCH(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = ship.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Which order?");
    markShipped(s.wallet, b.data.receiptId, b.data.tracking);
    return { ok: true };
  });
}
