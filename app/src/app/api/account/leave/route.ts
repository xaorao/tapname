import { z } from "zod";
import { handle, HttpError } from "@/server/http";
import { deletePage, stillOpen } from "@/server/leaving";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What still has to settle before this page can be deleted. */
export async function GET() {
  return handle(async () => ({ open: stillOpen((await requireSession()).wallet) }));
}

/** Deletes the signed-in person's page and its data, after they type the page's name. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = z.object({ confirm: z.string().max(80) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Type your page's name to confirm.");
    return deletePage(s.wallet, b.data.confirm);
  });
}
