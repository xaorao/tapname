import "server-only";
import { rmSync } from "node:fs";
import { join } from "node:path";
import type { Address } from "viem";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";

/** What still holds money for this page and must settle before the page can go. */
export function stillOpen(wallet: Address): string[] {
  const w = wallet.toLowerCase();
  const d = db();
  const out: string[] = [];
  const deals = (d.prepare("SELECT COUNT(*) AS n FROM deals WHERE (seller = ? OR buyer = ?) AND state = 'open'").get(w, w) as { n: number }).n;
  if (deals) out.push(`${deals} held payment${deals === 1 ? "" : "s"} (bookings, questions or commissions) not yet settled`);
  const campaigns = (d.prepare("SELECT COUNT(*) AS n FROM campaigns WHERE creator = ? AND cancelled = 0 AND ends_at > ?").get(w, now()) as { n: number }).n;
  if (campaigns) out.push(`${campaigns} campaign${campaigns === 1 ? "" : "s"} still running`);
  return out;
}

/**
 * Deletes a page and the personal data around it, in one transaction. The account on the chain, its money, its
 * passkeys and the public receipts stay: the person can still sign in and send their money out. Orders they placed as
 * a buyer stay too, because a seller may still owe them.
 */
export function deletePage(wallet: Address, confirm: string): { handle: string } {
  const w = wallet.toLowerCase();
  const d = db();
  const page = d.prepare("SELECT handle FROM pages WHERE wallet = ?").get(w) as { handle: string } | undefined;
  if (!page) throw new HttpError("There is no page to delete.", 404);
  if (confirm.trim().toLowerCase() !== page.handle) throw new HttpError(`Type ${page.handle} to confirm.`);
  const open = stillOpen(wallet);
  if (open.length) throw new HttpError(`Not yet: ${open.join(", and ")}. They settle on their own; delete the page once they have.`, 409);

  const files = d.prepare("SELECT id FROM files WHERE wallet = ?").all(w) as { id: string }[];
  const mine = "SELECT id FROM receipts WHERE payee = ? OR payer = ?";
  d.exec("BEGIN");
  try {
    for (const [sql, args] of [
      ["DELETE FROM notes WHERE receipt_id IN (" + mine + ")", [w, w]],
      ["DELETE FROM reviews WHERE wallet = ? OR buyer = ?", [w, w]],
      ["DELETE FROM board_posts WHERE wallet = ? OR author = ?", [w, w]],
      ["DELETE FROM follows WHERE wallet = ? OR follower = ?", [w, w]],
      ["DELETE FROM deliverables WHERE wallet = ?", [w]],
      ["DELETE FROM license_keys WHERE wallet = ?", [w]],
      ["DELETE FROM files WHERE wallet = ?", [w]],
      ["DELETE FROM codes WHERE wallet = ?", [w]],
      ["DELETE FROM redemptions WHERE wallet = ?", [w]],
      ["DELETE FROM orders WHERE wallet = ?", [w]],
      ["DELETE FROM lessons WHERE wallet = ?", [w]],
      ["DELETE FROM lesson_done WHERE wallet = ?", [w]],
      ["DELETE FROM rsvps WHERE wallet = ?", [w]],
      ["DELETE FROM checkins WHERE wallet = ?", [w]],
      ["DELETE FROM stamp_exchanges WHERE wallet = ?", [w]],
      ["DELETE FROM trials WHERE wallet = ?", [w]],
      ["DELETE FROM gifts WHERE wallet = ?", [w]],
      ["DELETE FROM pack_bookings WHERE wallet = ?", [w]],
      ["DELETE FROM requests WHERE wallet = ?", [w]],
      ["DELETE FROM webhook_deliveries WHERE wallet = ?", [w]],
      ["DELETE FROM webhooks WHERE wallet = ?", [w]],
      ["DELETE FROM stats WHERE wallet = ?", [w]],
      ["DELETE FROM block_times WHERE wallet = ?", [w]],
      ["DELETE FROM name_cache WHERE wallet = ?", [w]],
      ["DELETE FROM pages WHERE wallet = ?", [w]],
    ] as [string, string[]][]) d.prepare(sql).run(...args);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
  for (const f of files) rmSync(join(env.dataDir, "files", f.id), { force: true });
  return { handle: page.handle };
}
