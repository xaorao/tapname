import { z } from "zod";
import { pageUpdate } from "@/lib/blocks";
import { plainIssue } from "@/lib/issues";
import { normaliseHandle } from "@/lib/handle";
import { handle, HttpError } from "@/server/http";
import { createPage, handleAvailability, updatePage } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Is this handle free? Also says when it is a real `.qie` name the asker owns. */
export async function GET(req: Request) {
  return handle(async () => {
    const h = normaliseHandle(new URL(req.url).searchParams.get("handle") ?? "");
    const s = await getSession();
    return { handle: h, ...(await handleAvailability(h, s?.wallet)) };
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = z.object({ handle: z.string().max(80) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Choose a name first.");
    return { page: await createPage(s.wallet, normaliseHandle(b.data.handle)) };
  });
}

export async function PUT(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const raw = (await req.json().catch(() => null)) as { blocks?: { title?: string; type?: string }[] } | null;
    const b = pageUpdate.partial().safeParse(raw);
    if (!b.success) throw new HttpError(plainIssue(b.error.issues[0], Array.isArray(raw?.blocks) ? raw.blocks : []));
    return { page: updatePage(s.wallet, b.data) };
  });
}
