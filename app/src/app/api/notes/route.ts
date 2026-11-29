import { z } from "zod";
import { noteHash } from "@/lib/note";
import { db, now } from "@/server/db";
import { handle, HttpError } from "@/server/http";

export const runtime = "nodejs";

const body = z.object({
  memoHash: z.string().regex(/^0x[0-9a-f]{64}$/),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  body: z.string().trim().max(280),
  private: z.boolean().default(false),
  anonymous: z.boolean().default(false),
});

/**
 * Keeps a payer's note until its payment lands. The note is tied to the payment by its hash, which the payer signs
 * as part of the payment; a note whose hash is never paid for is never shown. A random salt keeps the hash from
 * revealing the note to anyone reading the chain.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("That note could not be saved.");
    if (noteHash(b.data.salt, b.data.body) !== b.data.memoHash) throw new HttpError("The note does not match its fingerprint.");
    const d = db();
    d.prepare("DELETE FROM pending_notes WHERE created_at < ?").run(now() - 3600);
    d.prepare("INSERT OR REPLACE INTO pending_notes (memo_hash, body, private, anonymous, created_at) VALUES (?, ?, ?, ?, ?)").run(
      b.data.memoHash,
      b.data.body,
      b.data.private ? 1 : 0,
      b.data.anonymous ? 1 : 0,
      now(),
    );
    return { ok: true };
  });
}
