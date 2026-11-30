import "server-only";
import { giftFor } from "./gifts";
import { randomBytes } from "node:crypto";
import { mkdirSync, statSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Address, isAddressEqual } from "viem";
import { receiptsAbi } from "@/lib/abi";
import { type ProductBlock, blockRef } from "@/lib/blocks";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { receiptRow, syncReceipts } from "./indexer";
import { pageByWallet } from "./pages";

/**
 * Things for sale and who may open them. Files live on this server's disk behind this module, so the storage can be
 * moved elsewhere without touching anything that calls it. Nothing here is ever sent with a public page.
 */
export const MAX_FILE = 25 * 1024 * 1024;
const QUOTA = 500 * 1024 * 1024;
/** A buyer is quoted in QIE at one moment and valued here at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

const dir = () => {
  const d = join(env.dataDir, "files");
  mkdirSync(d, { recursive: true });
  return d;
};

export type StoredFile = { id: string; wallet: string; name: string; mime: string; size: number };

export async function saveFile(wallet: Address, name: string, mime: string, bytes: Uint8Array): Promise<StoredFile> {
  if (bytes.byteLength === 0) throw new HttpError("That file is empty.");
  if (bytes.byteLength > MAX_FILE) throw new HttpError("Files can be up to 25 MB.", 413);
  const used = db().prepare("SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE wallet = ?").get(wallet.toLowerCase()) as { n: number };
  if (used.n + bytes.byteLength > QUOTA) throw new HttpError("You have used your 500 MB of file space. Remove a product to free some.", 413);
  const id = randomBytes(16).toString("hex");
  await writeFile(join(dir(), id), bytes);
  // keep the name as the person wrote it, in any script, without what could act as a path or a control character
  const clean = Array.from(name.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").replace(/^[.\s]+/, "").trim()).slice(0, 120).join("") || "file";
  db().prepare("INSERT INTO files (id, wallet, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, wallet.toLowerCase(), clean, mime.slice(0, 100) || "application/octet-stream", bytes.byteLength, now());
  return { id, wallet: wallet.toLowerCase(), name: clean, mime, size: bytes.byteLength };
}

export function fileById(id: string): StoredFile | null {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  return (db().prepare("SELECT id, wallet, name, mime, size FROM files WHERE id = ?").get(id) as StoredFile | undefined) ?? null;
}

export async function readStoredFile(id: string): Promise<Buffer> {
  const path = join(dir(), id);
  statSync(path);
  return readFile(path);
}

export type Deliverable = { kind: "file" | "link" | "text" | "keys" | "parcel"; fileId: string | null; secret: string; file?: StoredFile | null };

export function deliverableOf(owner: Address, blockId: string): Deliverable | null {
  const r = db().prepare("SELECT kind, file_id, secret FROM deliverables WHERE wallet = ? AND block_id = ?").get(owner.toLowerCase(), blockId) as
    | { kind: Deliverable["kind"]; file_id: string | null; secret: string }
    | undefined;
  if (!r) return null;
  return { kind: r.kind, fileId: r.file_id, secret: r.secret, file: r.file_id ? fileById(r.file_id) : null };
}

/** Sets what a product hands over. Only the page's owner can, and only for a product block that is on their page. */
export async function setDeliverable(owner: Address, blockId: string, d: { kind: Deliverable["kind"]; fileId?: string; secret?: string }) {
  const page = pageByWallet(owner);
  const block = page?.blocks.find((b) => b.id === blockId && b.type === "product");
  if (!block) throw new HttpError("Save the product on your page first.", 404);
  if (d.kind === "file") {
    const f = d.fileId ? fileById(d.fileId) : null;
    if (!f || f.wallet !== owner.toLowerCase()) throw new HttpError("Upload the file first.", 400);
  } else if (d.kind === "link") {
    if (!d.secret || !/^https?:\/\/\S+$/i.test(d.secret) || d.secret.length > 500) throw new HttpError("The private link must start with http or https.");
  } else if (d.kind === "parcel") {
    d = { kind: "parcel", secret: "" };
  } else if (d.kind === "keys") {
    const keys = (d.secret ?? "").split("\n").map((k) => k.trim()).filter(Boolean);
    if (keys.length === 0 || keys.length > 2000 || keys.some((k) => k.length > 200)) throw new HttpError("Paste one key per line, up to 2,000 keys.");
    addKeys(owner, blockId, keys);
    d = { kind: "keys", secret: "" };
  } else if (!d.secret?.trim() || d.secret.length > 4000) {
    throw new HttpError("Write what the buyer receives, up to 4,000 characters.");
  }
  const before = deliverableOf(owner, blockId);
  db()
    .prepare(
      `INSERT INTO deliverables (wallet, block_id, kind, file_id, secret) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(wallet, block_id) DO UPDATE SET kind = excluded.kind, file_id = excluded.file_id, secret = excluded.secret`,
    )
    .run(owner.toLowerCase(), blockId, d.kind, d.kind === "file" ? d.fileId! : null, d.kind === "file" ? "" : (d.secret ?? "").trim());
  // a replaced file is removed from disk so it stops counting against the owner's space
  if (before?.fileId && before.fileId !== d.fileId) {
    db().prepare("DELETE FROM files WHERE id = ? AND wallet = ?").run(before.fileId, owner.toLowerCase());
    await unlink(join(dir(), before.fileId)).catch(() => undefined);
  }
}

export type Access = { allowed: boolean; why: "owner" | "bought" | "gift" | "not-signed-in" | "not-bought" | "underpaid"; receiptId?: number };

/**
 * May `viewer` open this product? Yes if they own the page, or if the chain holds a receipt from the product's
 * checkout showing that they paid this owner for this product, and the payment was worth the price.
 * A receipt for another product, to another payee, from another source, or for a token amount, does not count.
 */
export async function accessTo(viewer: Address | null, owner: Address, product: ProductBlock): Promise<Access> {
  if (!viewer) return { allowed: false, why: "not-signed-in" };
  if (isAddressEqual(viewer, owner)) return { allowed: true, why: "owner" };
  const ref = blockRef(owner, product.id);
  await syncReceipts(0).catch(() => undefined);
  // Someone who was given this product holds it through the giver's receipt.
  const gift = giftFor(viewer, owner, product.id);
  // it opens for them as it would for a buyer, but they did not pay, so it is not theirs to review
  if (gift) return { allowed: true, why: "gift", receiptId: gift.receiptId };
  const id = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "latest", args: [ADDR.checkout, viewer, ref] });
  if (id === 0n) return { allowed: false, why: "not-bought" };
  const r = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "get", args: [id] });
  if (!isAddressEqual(r.payee, owner) || !isAddressEqual(r.payer, viewer) || r.ref !== ref || !isAddressEqual(r.source, ADDR.checkout)) {
    return { allowed: false, why: "not-bought" };
  }
  await syncReceipts(0).catch(() => undefined);
  const row = receiptRow(Number(id));
  // The latest receipt may be a small one made after a full one; any full payment for this product counts.
  const best = db()
    .prepare("SELECT MAX(usd_cents) AS cents FROM receipts WHERE payer = ? AND payee = ? AND ref = ? AND source = ? AND id NOT IN (SELECT receipt_id FROM gifts)")
    .get(viewer.toLowerCase(), owner.toLowerCase(), ref, ADDR.checkout.toLowerCase()) as { cents: number | null };
  // A purchase that was given away no longer counts for the giver.
  const latestGiven = !!row && !!db().prepare("SELECT 1 FROM gifts WHERE receipt_id = ?").get(row.id);
  const paid = Math.max(latestGiven ? 0 : (row?.usd_cents ?? 0), best.cents ?? 0);
  if (paid === 0 && latestGiven) return { allowed: false, why: "not-bought" };
  // A buyer who was given a discount code owes the discounted price.
  const discount = db().prepare("SELECT cents, code FROM redemptions WHERE wallet = ? AND block_id = ? AND buyer = ?").get(owner.toLowerCase(), product.id, viewer.toLowerCase()) as
    | { cents: number; code: string }
    | undefined;
  const owed = discount ? Math.min(product.price, discount.cents) : product.price;
  if (discount && paid >= owed * PRICE_TOLERANCE) {
    db().prepare("UPDATE redemptions SET used = 1 WHERE wallet = ? AND block_id = ? AND buyer = ?").run(owner.toLowerCase(), product.id, viewer.toLowerCase());
  }
  if (paid < owed * PRICE_TOLERANCE) return { allowed: false, why: "underpaid", receiptId: Number(id) };
  return { allowed: true, why: "bought", receiptId: Number(id) };
}

/** Adds licence keys to a product's pool, skipping any it already has. */
function addKeys(owner: Address, blockId: string, keys: string[]) {
  const has = new Set((db().prepare("SELECT key FROM license_keys WHERE wallet = ? AND block_id = ?").all(owner.toLowerCase(), blockId) as { key: string }[]).map((k) => k.key));
  const insert = db().prepare("INSERT INTO license_keys (wallet, block_id, key) VALUES (?, ?, ?)");
  for (const k of new Set(keys)) if (!has.has(k)) insert.run(owner.toLowerCase(), blockId, k);
}

export function keysLeft(owner: Address, blockId: string): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM license_keys WHERE wallet = ? AND block_id = ? AND buyer IS NULL").get(owner.toLowerCase(), blockId) as { n: number }).n;
}

/**
 * The key that belongs to a buyer. The first time a buyer who has paid asks, one unused key becomes theirs for good;
 * after that they always get the same one. Returns null if the seller's pool is empty.
 */
export function keyFor(owner: Address, blockId: string, buyer: Address, receiptId: number): string | null {
  const d = db();
  const mine = d.prepare("SELECT key FROM license_keys WHERE wallet = ? AND block_id = ? AND buyer = ?").get(owner.toLowerCase(), blockId, buyer.toLowerCase()) as { key: string } | undefined;
  if (mine) return mine.key;
  const taken = d
    .prepare(
      `UPDATE license_keys SET buyer = ?, receipt_id = ?
       WHERE id = (SELECT id FROM license_keys WHERE wallet = ? AND block_id = ? AND buyer IS NULL ORDER BY id LIMIT 1)
       RETURNING key`,
    )
    .get(buyer.toLowerCase(), receiptId, owner.toLowerCase(), blockId) as { key: string } | undefined;
  return taken?.key ?? null;
}

export type LibraryItem = { title: string; slug: string | null; owner: string; blockId: string; receiptId: number; time: number };

/** Everything an account has bought, found by matching its receipts to products that are still listed. */
export function libraryOf(buyer: Address, slugOf: (w: string) => string | null): LibraryItem[] {
  const rows = db()
    .prepare(
      // what they bought and still hold, and what they were given
      `SELECT payee, ref, MAX(id) AS id, MAX(time) AS time FROM (
         SELECT r.payee AS payee, r.ref AS ref, r.id AS id, r.time AS time FROM receipts r WHERE r.payer = ? AND r.id NOT IN (SELECT receipt_id FROM gifts)
         UNION ALL
         SELECT r.payee, r.ref, r.id, g.created_at FROM gifts g JOIN receipts r ON r.id = g.receipt_id WHERE g.recipient = ?
       ) GROUP BY payee, ref ORDER BY id DESC LIMIT 200`,
    )
    .all(buyer.toLowerCase(), buyer.toLowerCase()) as { payee: string; ref: string; id: number; time: number }[];
  const items: LibraryItem[] = [];
  for (const r of rows) {
    const page = pageByWallet(r.payee as Address);
    const product = page?.blocks.find((b) => b.type === "product" && blockRef(page.wallet, b.id) === r.ref);
    if (product) items.push({ title: product.title, slug: slugOf(r.payee), owner: r.payee, blockId: product.id, receiptId: r.id, time: r.time });
  }
  return items;
}

export function buyersOf(owner: Address, blockId: string): number {
  const r = db()
    .prepare("SELECT COUNT(DISTINCT payer) AS n FROM receipts WHERE payee = ? AND ref = ?")
    .get(owner.toLowerCase(), blockRef(owner, blockId)) as { n: number };
  return r.n;
}

export type SaleState = { open: boolean; why: "open" | "sold-out" | "ended"; left: number | null };

/** Whether a product can still be bought: not past its end time and not past its buyer limit. */
export function saleState(owner: Address, product: ProductBlock): SaleState {
  if (product.endsAt && Date.parse(product.endsAt) / 1000 <= now()) return { open: false, why: "ended", left: null };
  if (product.limit > 0) {
    const left = Math.max(0, product.limit - buyersOf(owner, product.id));
    return left === 0 ? { open: false, why: "sold-out", left: 0 } : { open: true, why: "open", left };
  }
  return { open: true, why: "open", left: null };
}
