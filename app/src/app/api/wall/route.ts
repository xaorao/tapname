import { z } from "zod";
import { db, now } from "@/server/db";
import { handle, HttpError } from "@/server/http";
import { receiptRow, syncReceipts } from "@/server/indexer";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";

const body = z.object({
  receiptId: z.number().int().positive(),
  reply: z.string().trim().max(200).optional(),
  hidden: z.boolean().optional(),
});

/** The page owner answers a payment or hides its note. Only the account that was paid may do this. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("That could not be saved.");
    await syncReceipts().catch(() => undefined);
    const r = receiptRow(b.data.receiptId);
    if (!r || r.payee !== s.wallet.toLowerCase()) throw new HttpError("You can only answer payments made to you.", 403);
    const d = db();
    d.prepare("INSERT OR IGNORE INTO notes (receipt_id, memo_hash, body, created_at) VALUES (?, ?, '', ?)").run(r.id, r.memo_hash, now());
    if (b.data.reply !== undefined) d.prepare("UPDATE notes SET reply = ? WHERE receipt_id = ?").run(b.data.reply, r.id);
    if (b.data.hidden !== undefined) d.prepare("UPDATE notes SET hidden = ? WHERE receipt_id = ?").run(b.data.hidden ? 1 : 0, r.id);
    return { ok: true };
  });
}
