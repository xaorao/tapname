import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { canRead, postBody, setPostBody } from "@/server/clubs";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The whole of a post, if the asker may read it; otherwise only what is needed to say how to get in. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const ownerRaw = q.get("owner") ?? "";
    if (!isAddress(ownerRaw)) throw new HttpError("Unknown post.", 404);
    const owner = getAddress(ownerRaw);
    const page = pageByWallet(owner);
    const post = page?.blocks.find((b) => b.id === q.get("block") && b.type === "post");
    const s = await getSession();
    if (!page || !post || post.type !== "post") {
      if (s && s.wallet.toLowerCase() === owner.toLowerCase()) return { gate: { allowed: true, why: "owner" }, body: "" };
      throw new HttpError("Unknown post.", 404);
    }
    const gate = await canRead(s?.wallet ?? null, page, post);
    return gate.allowed ? { gate, body: postBody(owner, post.id) } : { gate };
  });
}

const body = z.object({ blockId: z.string().regex(/^[a-z0-9]{6,16}$/), body: z.string().max(20_000) });

export async function PUT(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("A post can be up to 20,000 characters.");
    setPostBody(s.wallet, b.data.blockId, b.data.body);
    return { ok: true };
  });
}
