import { z } from "zod";
import { normaliseHandle } from "@/lib/handle";
import { handle, HttpError } from "@/server/http";
import { adoptName, renamePage } from "@/server/pages";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";

/** Switch the signed-in account's page to a `.qie` name that account owns on the chain. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = z.object({ name: z.string().max(80) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Type the name first.");
    return { page: await adoptName(s.wallet, normaliseHandle(b.data.name)) };
  });
}

/** Move the signed-in account's page to another free name. */
export async function PUT(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = z.object({ handle: z.string().max(80) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Type the new name first.");
    return { page: await renamePage(s.wallet, normaliseHandle(b.data.handle)) };
  });
}
