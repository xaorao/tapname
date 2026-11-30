import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { accessTo, deliverableOf, keyFor, keysLeft, setDeliverable } from "@/server/products";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the signed-in account may open of one product. The thing itself is returned only when access is allowed. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const ownerRaw = q.get("owner") ?? "";
    if (!isAddress(ownerRaw)) throw new HttpError("Unknown product.", 404);
    const owner = getAddress(ownerRaw);
    const blockId = q.get("block") ?? "";
    const product = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "product");
    const session = await getSession();
    if (!product || product.type !== "product") {
      // The owner's editor asks about a product in the moment before it is saved to the page: nothing is attached yet.
      if (session && session.wallet.toLowerCase() === owner.toLowerCase()) {
        return { access: { allowed: true, why: "owner" as const }, ready: false };
      }
      throw new HttpError("Unknown product.", 404);
    }
    const access = await accessTo(session?.wallet ?? null, owner, product);
    const d = deliverableOf(owner, blockId);
    const stock = d?.kind === "keys" ? keysLeft(owner, blockId) : null;
    if (!access.allowed || !d) return { access, ready: !!d && stock !== 0, stock };
    // A licence key is handed to a buyer once and stays theirs; the owner sees how many are left instead.
    const key = d.kind === "keys" && (access.why === "bought" || access.why === "gift") && session ? keyFor(owner, blockId, session.wallet, access.receiptId ?? 0) : null;
    return {
      access,
      ready: true,
      stock,
      kind: d.kind,
      secret: d.kind === "file" ? null : d.kind === "keys" ? key : d.secret,
      file: d.kind === "file" && d.file ? { id: d.file.id, name: d.file.name, size: d.file.size } : null,
    };
  });
}

const body = z.object({
  blockId: z.string().regex(/^[a-z0-9]{6,16}$/),
  kind: z.enum(["file", "link", "text", "keys", "parcel"]),
  fileId: z.string().regex(/^[0-9a-f]{32}$/).optional(),
  secret: z.string().max(400_000).optional(),
});

export async function PUT(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("That could not be saved.");
    await setDeliverable(s.wallet, b.data.blockId, b.data);
    return { ok: true };
  });
}
