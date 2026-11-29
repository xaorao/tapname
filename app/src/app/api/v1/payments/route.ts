import { getAddress, isAddress } from "viem";
import { orderRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { db } from "@/server/db";
import { HttpError } from "@/server/http";
import { type ReceiptRow, syncReceipts } from "@/server/indexer";
import { lookup } from "@/server/profile";
import { preflight, publicJson, toPublic } from "@/server/publicapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * Has an order been paid? Give the payee (a name or an address) and the order id used at checkout.
 * Returns every checkout receipt for that order and their total, so the caller can compare it with the price.
 */
export async function GET(req: Request) {
  return publicJson(async () => {
    const q = new URL(req.url).searchParams;
    const who = (q.get("payee") ?? "").trim();
    const order = q.get("order") ?? "";
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(order)) throw new HttpError("Give the order id used at checkout.", 400);
    let payee;
    if (isAddress(who, { strict: false })) payee = getAddress(who.toLowerCase());
    else {
      if (!/^[a-zA-Z0-9.-]{1,70}$/.test(who)) throw new HttpError("Give the payee as a name or an address.", 400);
      let r = await lookup(who);
      if ("redirect" in r) r = await lookup(r.redirect.slice(1));
      if (!("profile" in r)) throw new HttpError("No such name.", 404);
      payee = r.profile.payee;
    }
    await syncReceipts(0).catch(() => undefined);
    const ref = orderRef(payee, order);
    const rows = db()
      .prepare("SELECT * FROM receipts WHERE payee = ? AND ref = ? AND source = ? ORDER BY id")
      .all(payee.toLowerCase(), ref, ADDR.checkout.toLowerCase()) as ReceiptRow[];
    return { payee, order, ref, paid: rows.length > 0, paidUsdCents: rows.reduce((n, r) => n + r.usd_cents, 0), receipts: rows.map(toPublic) };
  });
}
