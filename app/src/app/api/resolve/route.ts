import { getAddress, isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { lookup } from "@/server/profile";
import { slugOf } from "@/server/labels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Who does this text mean? A `.qie` name, one of our pages, or a plain address. */
export async function GET(req: Request) {
  return handle(async () => {
    const to = (new URL(req.url).searchParams.get("to") ?? "").trim();
    if (!to) throw new HttpError("Type a name or an address.");
    if (isAddress(to, { strict: false })) {
      const address = getAddress(to.toLowerCase());
      return { kind: "address" as const, payee: address, slug: slugOf(address), qieName: null, label: null };
    }
    if (!/^[a-zA-Z0-9.-]{1,70}$/.test(to)) return { kind: "unknown" as const };
    const r = await lookup(to);
    const p = "profile" in r ? r.profile : "redirect" in r ? await lookup(r.redirect.slice(1)).then((x) => ("profile" in x ? x.profile : null)) : null;
    if (!p) return { kind: "unknown" as const };
    return { kind: "name" as const, payee: p.payee, slug: p.slug, qieName: p.qieName, label: p.page?.displayName || p.slug, received: p.received };
  });
}
