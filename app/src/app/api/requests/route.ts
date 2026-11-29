import { z } from "zod";
import { handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { cancelRequest, createRequest, requestsOf } from "@/server/requests";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    await syncReceipts().catch(() => undefined);
    return { requests: requestsOf(s.wallet) };
  });
}

const body = z.object({ cents: z.number().int().min(50).max(50_000), note: z.string().trim().max(140).default("") });

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Ask for between $0.50 and $500.");
    return { request: createRequest(s.wallet, b.data.cents, b.data.note) };
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const id = new URL(req.url).searchParams.get("id") ?? "";
    cancelRequest(s.wallet, id);
    return { ok: true };
  });
}
