import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { boardView, pinMessage, removeMessage, writeMessage } from "@/server/board";
import { handle, HttpError } from "@/server/http";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[a-z0-9]{6,16}$/;

/** A board's messages for a viewer it is open to; otherwise only the reason it is closed. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const raw = q.get("owner") ?? "";
    const blockId = q.get("block") ?? "";
    if (!isAddress(raw) || !ID.test(blockId)) throw new HttpError("No such board.", 404);
    return boardView((await getSession())?.wallet ?? null, getAddress(raw), blockId);
  });
}

const base = { owner: z.string().regex(/^0x[0-9a-fA-F]{40}$/), blockId: z.string().regex(ID) };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("write"), ...base, body: z.string().trim().min(1).max(1000), parentId: z.number().int().positive().nullable().default(null) }),
  z.object({ action: z.literal("remove"), ...base, id: z.number().int().positive() }),
  z.object({ action: z.literal("pin"), ...base, id: z.number().int().positive(), pinned: z.boolean() }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Write something, up to 1,000 characters.");
    const d = b.data;
    const owner = getAddress(d.owner);
    if (d.action === "write") await writeMessage(s.wallet, owner, d.blockId, d.body, d.parentId);
    else if (d.action === "remove") removeMessage(s.wallet, owner, d.blockId, d.id);
    else pinMessage(s.wallet, owner, d.blockId, d.id, d.pinned);
    return { ok: true };
  });
}
