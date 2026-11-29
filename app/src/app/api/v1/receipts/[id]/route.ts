import { receiptsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { HttpError } from "@/server/http";
import { receiptRow, syncReceipts } from "@/server/indexer";
import { preflight, publicJson, toPublic } from "@/server/publicapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** One receipt by its number. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return publicJson(async () => {
    const raw = (await params).id;
    if (!/^[0-9]{1,12}$/.test(raw)) throw new HttpError("That is not a receipt number.", 400);
    const id = Number(raw);
    await syncReceipts(0).catch(() => undefined);
    let r = receiptRow(id);
    if (!r) {
      // Not in our copy yet. Ask the chain how many receipts exist before saying "no such receipt": if this one
      // exists, our copy is only behind, and the caller should ask again shortly rather than be told it is not there.
      const count = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "count" }).catch(() => null);
      if (count === null) throw new HttpError("The QIE network could not be reached just now. Try again in a moment.", 503);
      if (BigInt(id) > count || id === 0) throw new HttpError("No such receipt.", 404);
      await syncReceipts(0).catch(() => undefined);
      r = receiptRow(id);
      if (!r) throw new HttpError("This receipt is on the chain but not read yet. Try again in a moment.", 503);
    }
    return { receipt: toPublic(r) };
  });
}
