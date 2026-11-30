import { z } from "zod";
import { getAddress, isAddress } from "viem";
import { clientIp, handle, HttpError } from "@/server/http";
import { syncReceipts } from "@/server/indexer";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";
import { audienceCsv, audienceOf, recordSeen, statsOf } from "@/server/stats";
import { ipKey } from "@/server/ipkey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The owner's statistics, their audience list, or the audience as a file. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get("what") === "audience.csv") {
    const s = await getSession();
    const page = s && pageByWallet(s.wallet);
    if (!page) return new Response("Please sign in first.", { status: 401 });
    await syncReceipts().catch(() => undefined);
    return new Response(audienceCsv(audienceOf(page)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${page.handle}-audience.csv"`, "Cache-Control": "private, no-store" },
    });
  }
  return handle(async () => {
    const s = await requireSession();
    const page = pageByWallet(s.wallet);
    if (!page) throw new HttpError("You do not have a page yet.", 404);
    await syncReceipts().catch(() => undefined);
    if (q.get("what") === "audience") return { people: audienceOf(page) };
    const days = [7, 30, 90].includes(Number(q.get("days"))) ? Number(q.get("days")) : 7;
    return { stats: statsOf(page, days) };
  });
}

const body = z.object({ owner: z.string(), kind: z.enum(["view", "click"]), block: z.string().regex(/^$|^[a-z0-9]{6,16}$/).default("") });

/** A page was seen or a block was clicked. Open to everyone; the owner's own visits are not counted. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success || !isAddress(b.data.owner)) throw new HttpError("That could not be counted.");
    const owner = getAddress(b.data.owner);
    const page = pageByWallet(owner);
    if (!page || (b.data.block && !page.blocks.some((x) => x.id === b.data.block))) return { ok: true };
    const s = await getSession();
    if (s && s.wallet.toLowerCase() === owner.toLowerCase()) return { ok: true };
    // one visitor = one connection and browser; kept as a keyed fingerprint, never the address itself
    const visitor = ipKey(`${clientIp(req)}|${req.headers.get("user-agent") ?? ""}`).slice(2, 18);
    recordSeen(owner, b.data.kind, b.data.kind === "view" ? "" : b.data.block, visitor);
    return { ok: true };
  });
}
