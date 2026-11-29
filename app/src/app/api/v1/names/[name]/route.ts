import { HttpError } from "@/server/http";
import { lookup } from "@/server/profile";
import { preflight, publicJson } from "@/server/publicapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Who a name pays: a `.qie` name read from the chain, or one of our pages. */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  return publicJson(async () => {
    const raw = decodeURIComponent((await params).name);
    if (!/^[a-zA-Z0-9.-]{1,70}$/.test(raw)) throw new HttpError("That is not a name.", 400);
    let r = await lookup(raw);
    if ("redirect" in r) r = await lookup(r.redirect.slice(1));
    if (!("profile" in r)) throw new HttpError("No such name.", 404);
    const p = r.profile;
    return { name: p.slug, payee: p.payee, qieName: p.qieName, hasPage: !!p.page, displayName: p.page?.displayName || p.slug, paymentsReceived: p.received };
  });
}
