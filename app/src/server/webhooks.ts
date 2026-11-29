import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import type { Address } from "viem";
import { isPublicIp } from "@/lib/netguard";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import type { ReceiptRow } from "./indexer";
import { toPublic } from "./publicapi";

/**
 * Webhooks: when an account is paid, our server tells an address the account owner chose. Each message is signed
 * with a secret only the owner has, so the receiver can tell it is from us and has not been changed.
 */
const RETRY_AFTER = [10, 60, 300, 1800, 7200]; // seconds; after the last one the delivery is given up
const TIMEOUT_MS = 5000;

type Hook = { wallet: string; url: string; secret: string; cursor: number };

/** The address must be https and must not lead to this machine or a private network. */
async function checkTarget(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError("That is not a web address.");
  }
  if (u.username || u.password) throw new HttpError("Leave out the user name and password.");
  if (env.allowLocalWebhooks) {
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new HttpError("The address must start with https.");
    return u;
  }
  if (u.protocol !== "https:") throw new HttpError("The address must start with https.");
  let found: { address: string }[];
  try {
    found = await dnsLookup(u.hostname.replace(/^\[|\]$/g, ""), { all: true });
  } catch {
    throw new HttpError("That address could not be found.");
  }
  if (found.length === 0 || found.some((a) => !isPublicIp(a.address))) throw new HttpError("That address is not on the public internet.");
  return u;
}

export function webhookOf(wallet: Address): { url: string; secret: string } | null {
  const h = db().prepare("SELECT url, secret FROM webhooks WHERE wallet = ?").get(wallet.toLowerCase()) as { url: string; secret: string } | undefined;
  return h ?? null;
}

/** Sets where payment events go. Only payments from now on are sent; older ones are not replayed. */
export async function setWebhook(wallet: Address, url: string): Promise<{ url: string; secret: string }> {
  const u = await checkTarget(url);
  const last = (db().prepare("SELECT COALESCE(MAX(id), 0) AS id FROM receipts").get() as { id: number }).id;
  const secret = webhookOf(wallet)?.secret ?? `whsec_${randomBytes(24).toString("hex")}`;
  db()
    .prepare(
      `INSERT INTO webhooks (wallet, url, secret, cursor, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(wallet) DO UPDATE SET url = excluded.url`,
    )
    .run(wallet.toLowerCase(), u.toString(), secret, last, now());
  return webhookOf(wallet)!;
}

export function removeWebhook(wallet: Address) {
  db().prepare("DELETE FROM webhooks WHERE wallet = ?").run(wallet.toLowerCase());
  db().prepare("DELETE FROM webhook_deliveries WHERE wallet = ? AND done = 0").run(wallet.toLowerCase());
}

export function recentDeliveries(wallet: Address) {
  return db()
    .prepare("SELECT id, receipt_id AS receiptId, attempts, done, last_status AS status, created_at AS at FROM webhook_deliveries WHERE wallet = ? ORDER BY id DESC LIMIT 10")
    .all(wallet.toLowerCase()) as { id: number; receiptId: number; attempts: number; done: number; status: string; at: number }[];
}

export const sign = (secret: string, t: number, body: string) => createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");

async function post(hook: { url: string; secret: string }, payload: object): Promise<string> {
  const body = JSON.stringify(payload);
  const t = now();
  try {
    // The address is checked again at the moment of sending, because a name can be pointed somewhere else later.
    const u = await checkTarget(hook.url);
    const res = await fetch(u, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "Content-Type": "application/json", "User-Agent": "Tapname-Webhooks/1", "Tapname-Signature": `t=${t},v1=${sign(hook.secret, t, body)}` },
      body,
    });
    return String(res.status);
  } catch (e) {
    return e instanceof HttpError ? "refused" : "unreachable";
  }
}

const ok = (status: string) => /^2\d\d$/.test(status);

/** A test message, sent at once, so the owner can check their receiver. */
export async function sendTest(wallet: Address): Promise<{ status: string; ok: boolean }> {
  const hook = webhookOf(wallet);
  if (!hook) throw new HttpError("Set an address first.", 409);
  const status = await post(hook, { type: "ping", created: now(), message: "This is a test from Tapname." });
  return { status, ok: ok(status) };
}

let pumping = false;

/**
 * Queues a message for every new payment to an account with a webhook, then sends what is due. Called after the
 * indexer has read new blocks. A failed delivery is tried again later, five times in all, with longer waits.
 */
export async function pumpWebhooks() {
  if (pumping) return;
  pumping = true;
  try {
    const d = db();
    const hooks = d.prepare("SELECT wallet, url, secret, cursor FROM webhooks").all() as Hook[];
    for (const h of hooks) {
      const fresh = d.prepare("SELECT id FROM receipts WHERE payee = ? AND id > ? ORDER BY id LIMIT 200").all(h.wallet, h.cursor) as { id: number }[];
      for (const r of fresh) d.prepare("INSERT OR IGNORE INTO webhook_deliveries (wallet, receipt_id, next_at, created_at) VALUES (?, ?, ?, ?)").run(h.wallet, r.id, now(), now());
      if (fresh.length) d.prepare("UPDATE webhooks SET cursor = ? WHERE wallet = ?").run(fresh[fresh.length - 1].id, h.wallet);
    }
    const due = d
      .prepare(
        `SELECT q.id AS id, q.receipt_id AS receipt_id, q.attempts AS attempts, w.url AS url, w.secret AS secret
         FROM webhook_deliveries q JOIN webhooks w ON w.wallet = q.wallet WHERE q.done = 0 AND q.next_at <= ? ORDER BY q.id LIMIT 20`,
      )
      .all(now()) as { id: number; receipt_id: number; attempts: number; url: string; secret: string }[];
    for (const q of due) {
      const r = d.prepare("SELECT * FROM receipts WHERE id = ?").get(q.receipt_id) as ReceiptRow | undefined;
      if (!r) continue;
      const status = await post(q, { type: "payment.received", id: `evt_${q.id}`, created: now(), receipt: toPublic(r) });
      const attempts = q.attempts + 1;
      const giveUp = attempts > RETRY_AFTER.length;
      d.prepare("UPDATE webhook_deliveries SET attempts = ?, last_status = ?, done = ?, next_at = ? WHERE id = ?").run(
        attempts,
        status,
        ok(status) ? 1 : giveUp ? 2 : 0,
        ok(status) || giveUp ? 0 : now() + RETRY_AFTER[attempts - 1],
        q.id,
      );
    }
  } finally {
    pumping = false;
  }
}
