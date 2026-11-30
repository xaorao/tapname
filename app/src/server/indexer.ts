import "server-only";
import { type Address, type Hex, parseAbiItem } from "viem";
import { publicClient } from "@/lib/chain";
import { requestRef } from "@/lib/blocks";
import { getPrice } from "@/lib/price";
import { campaignsAbi, escrowAbi, streamsAbi } from "@/lib/abi";
import { ADDR, DEPLOY_BLOCK } from "@/lib/config";
import { db, now } from "./db";
import { enqueueTrace } from "./activity";

/**
 * Copies the product's payment events from the chain into the database, so lists and totals are fast.
 * It is only a cache: every row can be rebuilt from the chain, and receipt pages read the chain itself.
 */
const RECORDED = parseAbiItem(
  "event Recorded(uint256 indexed id, address indexed source, address indexed payer, address payee, address token, uint256 amount, uint256 fee, bytes32 ref, bytes32 memoHash)",
);
/** Sources whose receipts the product trusts. A receipt written by any other contract is ignored. */
export const TRUSTED_SOURCES: Address[] = [ADDR.checkout, ADDR.escrow, ADDR.campaigns, ADDR.streams];

const CHUNK = 2_000n;

/** A money request is paid with a reference made from its id. This finds the request a reference belongs to. */
function requestIdFor(ref: Hex): string | null {
  const r = db().prepare("SELECT id FROM requests WHERE status = 'open'").all() as { id: string }[];
  for (const { id } of r) if (requestRef(id) === ref) return id;
  return null;
}
const ZERO32 = "0x" + "00".repeat(32);

function cursor(): bigint {
  const r = db().prepare("SELECT v FROM kv WHERE k = 'indexer.block'").get() as { v: string } | undefined;
  return r ? BigInt(r.v) : DEPLOY_BLOCK - 1n;
}

/** The same dollar price the pay screen shows, so a payment is valued here at what the payer was told. */
async function usdCentsPerQieE8(): Promise<bigint> {
  try {
    return (await getPrice()).usdE8;
  } catch {
    return 0n;
  }
}

let running: Promise<void> | null = null;
/** A run promised to callers who need everything up to now, to start as soon as the one in progress ends. */
let queued: Promise<void> | null = null;
let lastRun = 0;

/**
 * Brings the database up to the newest block. Safe to call often; calls made close together share one run.
 * `maxAgeMs = 0` means "include everything up to this moment": if a run is already going, it may have started
 * before the block the caller cares about, so one more run follows it rather than handing back the older one.
 */
export function syncReceipts(maxAgeMs = 1500): Promise<void> {
  if (running) {
    if (maxAgeMs > 0) return running;
    queued ??= running.catch(() => undefined).then(() => {
      queued = null;
      return startRun();
    });
    return queued;
  }
  if (Date.now() - lastRun < maxAgeMs) return Promise.resolve();
  return startRun();
}

function startRun(): Promise<void> {
  if (running) return running;
  running = run().finally(() => {
    running = null;
    lastRun = Date.now();
    // Tell the apps that asked to hear about payments. Never allowed to slow down or break reading the chain.
    void import("./webhooks").then((m) => m.pumpWebhooks()).catch(() => undefined);
    // Send finished campaigns' pledges on to their creators, or back to their backers.
    void import("./campaigns").then((m) => m.keepCampaigns()).catch(() => undefined);
    // Read what moved in new transactions, for everyone's activity list.
    void import("./activity").then((m) => m.syncMoves()).catch(() => undefined);
    void import("./streams").then((m) => m.keepStreams()).catch(() => undefined);
    void import("./deals").then((m) => m.keepDeals()).catch(() => undefined);
  });
  return running;
}

async function run() {
  // Never a cached answer: a page opened the moment a payment lands must see the block it landed in.
  const head = await publicClient.getBlockNumber({ cacheTime: 0 });
  let from = cursor() + 1n;
  if (from > head) return;
  const price = await usdCentsPerQieE8();
  const d = db();
  const insert = d.prepare(
    `INSERT OR IGNORE INTO receipts (id, source, payer, payee, token, amount, fee, ref, memo_hash, time, block, tx_hash, usd_cents)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const bindNote = d.prepare(
    `INSERT OR IGNORE INTO notes (receipt_id, memo_hash, body, private, anonymous, created_at)
     SELECT ?, memo_hash, body, private, anonymous, ? FROM pending_notes WHERE memo_hash = ?`,
  );
  const autoThanks = d.prepare("SELECT auto_thanks AS t FROM pages WHERE wallet = ?");
  const ensureNote = d.prepare("INSERT OR IGNORE INTO notes (receipt_id, memo_hash, body, created_at) VALUES (?, ?, '', ?)");
  const setThanks = d.prepare("UPDATE notes SET reply = ? WHERE receipt_id = ? AND reply = ''");
  const dropPending = d.prepare("DELETE FROM pending_notes WHERE memo_hash = ?");
  const payRequest = d.prepare("UPDATE requests SET status = 'paid', receipt_id = ? WHERE id = ? AND status IN ('open', 'declined') AND wallet = ?");
  const saveCursor = d.prepare("INSERT INTO kv (k, v) VALUES ('indexer.block', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v");

  while (from <= head) {
    const to = from + CHUNK - 1n > head ? head : from + CHUNK - 1n;
    const logs = await publicClient.getLogs({
      address: ADDR.receipts,
      event: RECORDED,
      args: { source: TRUSTED_SOURCES },
      fromBlock: from,
      toBlock: to,
    });
    const times = new Map<bigint, number>();
    for (const l of logs) {
      if (!times.has(l.blockNumber)) {
        const b = await publicClient.getBlock({ blockNumber: l.blockNumber });
        times.set(l.blockNumber, Number(b.timestamp));
      }
      const a = l.args;
      enqueueTrace(l.transactionHash);
      // native QIE has 18 decimals, the price 8: cents = wei * price / 1e24. QUSDC has 6 decimals: cents = units / 1e4.
      const cents = a.token === "0x0000000000000000000000000000000000000000" ? (a.amount! * price + 5n * 10n ** 23n) / 10n ** 24n : a.amount! / 10_000n;
      insert.run(
        Number(a.id),
        a.source!.toLowerCase(),
        a.payer!.toLowerCase(),
        a.payee!.toLowerCase(),
        a.token!.toLowerCase(),
        a.amount!.toString(),
        a.fee!.toString(),
        a.ref as Hex,
        a.memoHash as Hex,
        times.get(l.blockNumber)!,
        Number(l.blockNumber),
        l.transactionHash,
        Number(cents),
      );
      const requestId = requestIdFor(a.ref as Hex);
      if (requestId) payRequest.run(Number(a.id), requestId, a.payee!.toLowerCase());
      if (a.memoHash !== ZERO32) {
        bindNote.run(Number(a.id), now(), a.memoHash as Hex);
        dropPending.run(a.memoHash as Hex);
      }
      // An owner's automatic thank-you, for payments that have just happened. Never added when old blocks are re-read.
      // It comes after the payer's own note is attached, so it can never take that note's place.
      const blockTime = times.get(l.blockNumber)!;
      if (now() - blockTime < 3600) {
        const thanks = (autoThanks.get(a.payee!.toLowerCase()) as { t: string } | undefined)?.t;
        if (thanks) {
          ensureNote.run(Number(a.id), a.memoHash as Hex, now());
          setThanks.run(thanks, Number(a.id));
        }
      }
    }
    // Escrow deals: opened, then released to the seller or refunded to the buyer.
    const deals = await publicClient.getContractEvents({ address: ADDR.escrow, abi: escrowAbi, fromBlock: from, toBlock: to });
    for (const l of deals) {
      enqueueTrace(l.transactionHash);
      if (l.eventName === "Opened") {
        const a = l.args;
        if (!times.has(l.blockNumber)) times.set(l.blockNumber, Number((await publicClient.getBlock({ blockNumber: l.blockNumber })).timestamp));
        d.prepare(
          `INSERT OR IGNORE INTO deals (id, buyer, seller, amount, cancel_by, release_at, expires_at, ref, memo_hash, state, opened_at, tx_hash, usd_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
        ).run(
          Number(a.id), a.buyer!.toLowerCase(), a.seller!.toLowerCase(), a.amount!.toString(), a.cancelBy!, a.releaseAt!, a.expiresAt!, a.ref as Hex, a.memoHash as Hex,
          times.get(l.blockNumber)!, l.transactionHash, Number((a.amount! * price + 5n * 10n ** 23n) / 10n ** 24n),
        );
        if (a.memoHash !== ZERO32) {
          // what the buyer wrote when paying, bound to the deal by the hash they signed
          d.prepare("INSERT OR IGNORE INTO deal_notes (deal_id, memo_hash, question) SELECT ?, memo_hash, body FROM pending_notes WHERE memo_hash = ?").run(Number(a.id), a.memoHash as Hex);
          dropPending.run(a.memoHash as Hex);
        }
      } else if (l.eventName === "Released") {
        d.prepare("UPDATE deals SET state = 'released', receipt_id = ? WHERE id = ?").run(Number(l.args.receiptId), Number(l.args.id));
      } else if (l.eventName === "Refunded") {
        d.prepare("UPDATE deals SET state = 'refunded' WHERE id = ?").run(Number(l.args.id));
      }
    }
    // Campaigns: created, pledged to, cancelled, and each pledge sent on to the creator or back to its backer.
    const funding = await publicClient.getContractEvents({ address: ADDR.campaigns, abi: campaignsAbi, fromBlock: from, toBlock: to });
    for (const l of funding) {
      enqueueTrace(l.transactionHash);
      if (l.eventName === "Created") {
        if (!times.has(l.blockNumber)) times.set(l.blockNumber, Number((await publicClient.getBlock({ blockNumber: l.blockNumber })).timestamp));
        d.prepare("INSERT OR IGNORE INTO campaigns (id, creator, goal, ends_at, ref, created_at, tx_hash) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
          Number(l.args.id), l.args.creator!.toLowerCase(), l.args.goal!.toString(), l.args.endsAt!, l.args.ref as Hex, times.get(l.blockNumber)!, l.transactionHash,
        );
      } else if (l.eventName === "Pledged") {
        const key = [Number(l.args.id), l.args.backer!.toLowerCase()] as const;
        const before = d.prepare("SELECT amount FROM pledges WHERE campaign_id = ? AND backer = ?").get(...key) as { amount: string } | undefined;
        d.prepare("INSERT INTO pledges (campaign_id, backer, amount) VALUES (?, ?, ?) ON CONFLICT(campaign_id, backer) DO UPDATE SET amount = excluded.amount").run(
          ...key, (BigInt(before?.amount ?? "0") + l.args.amount!).toString(),
        );
      } else if (l.eventName === "Cancelled") {
        d.prepare("UPDATE campaigns SET cancelled = 1 WHERE id = ?").run(Number(l.args.id));
      } else if (l.eventName === "Settled") {
        d.prepare("UPDATE pledges SET state = 'settled', receipt_id = ? WHERE campaign_id = ? AND backer = ?").run(Number(l.args.receiptId), Number(l.args.id), l.args.backer!.toLowerCase());
      } else if (l.eventName === "Refunded") {
        d.prepare("UPDATE pledges SET state = 'refunded' WHERE campaign_id = ? AND backer = ?").run(Number(l.args.id), l.args.backer!.toLowerCase());
      }
    }
    // Streams: opened, paid out in pieces, and sometimes stopped. The contract is read for the figures after each
    // event, so our copy is exactly what the chain holds.
    const flowing = await publicClient.getContractEvents({ address: ADDR.streams, abi: streamsAbi, fromBlock: from, toBlock: to });
    for (const l of flowing) enqueueTrace(l.transactionHash);
    for (const id of new Set(flowing.map((l) => l.args.id!))) {
      const s = await publicClient.readContract({ address: ADDR.streams, abi: streamsAbi, functionName: "get", args: [id] });
      const opened = flowing.find((l) => l.eventName === "Opened" && l.args.id === id);
      d.prepare(
        `INSERT INTO streams (id, sender, payee, total, paid, start_at, end_at, stopped, ref, tx_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET total = excluded.total, paid = excluded.paid, end_at = excluded.end_at, stopped = excluded.stopped`,
      ).run(Number(id), s.sender.toLowerCase(), s.payee.toLowerCase(), s.total.toString(), s.paid.toString(), s.start, s.end, s.stopped ? 1 : 0, s.ref, opened?.transactionHash ?? "");
    }
    saveCursor.run(to.toString());
    from = to + 1n;
  }
}

/** Forgets everything indexed, so the next sync rebuilds it from the chain. Notes are kept. */
export function resetIndex() {
  const d = db();
  d.exec("DELETE FROM receipts; DELETE FROM deals; DELETE FROM campaigns; DELETE FROM pledges; DELETE FROM streams; DELETE FROM kv WHERE k = 'indexer.block';");
}

export type ReceiptRow = {
  id: number;
  source: string;
  payer: string;
  payee: string;
  token: string;
  amount: string;
  fee: string;
  ref: string;
  memo_hash: string;
  time: number;
  block: number;
  tx_hash: string;
  usd_cents: number;
};

export function receiptRow(id: number): ReceiptRow | null {
  return (db().prepare("SELECT * FROM receipts WHERE id = ?").get(id) as ReceiptRow | undefined) ?? null;
}

export type WallEntry = ReceiptRow & {
  body: string | null;
  reply: string | null;
  private: number | null;
  anonymous: number | null;
  hidden: number | null;
};

/** Every payment to an account with its note, exactly as stored. For the account's own owner only. */
export function wallOf(payee: Address, limit = 20): WallEntry[] {
  return db()
    .prepare(
      `SELECT r.*, n.body AS body, n.reply AS reply, n.private AS private, n.anonymous AS anonymous, n.hidden AS hidden FROM receipts r
       LEFT JOIN notes n ON n.receipt_id = r.id
       WHERE r.payee = ? ORDER BY r.id DESC LIMIT ?`,
    )
    .all(payee.toLowerCase(), limit) as WallEntry[];
}

/**
 * The wall as strangers may see it: a private or hidden note is left out, and a payer who asked not to be named
 * is not named. The payment itself is still listed, because it is public on the chain anyway.
 */
export function publicWallOf(payee: Address, limit = 20): WallEntry[] {
  return wallOf(payee, limit).map((w) => {
    const visible = w.body !== null && !w.private && !w.hidden;
    return { ...w, body: visible && w.body ? w.body : null, reply: visible ? w.reply : null };
  });
}

/** How much one reference of an account's page has raised, for goals. */
export function raisedFor(payee: Address, ref: string): { cents: number; supporters: number } {
  return db()
    .prepare("SELECT COALESCE(SUM(usd_cents), 0) AS cents, COUNT(DISTINCT payer) AS supporters FROM receipts WHERE payee = ? AND ref = ?")
    .get(payee.toLowerCase(), ref) as { cents: number; supporters: number };
}

export type Supporter = { payer: string; cents: number; payments: number; anonymous: number };

/** People who gave the most, in order. Someone who asked not to be named on every payment stays unnamed. */
export function topSupporters(payee: Address, limit = 10, sinceUnix = 0): Supporter[] {
  return db()
    .prepare(
      `SELECT r.payer AS payer, SUM(r.usd_cents) AS cents, COUNT(*) AS payments, MIN(COALESCE(n.anonymous, 0)) AS anonymous
       FROM receipts r LEFT JOIN notes n ON n.receipt_id = r.id
       WHERE r.payee = ? AND r.time >= ? GROUP BY r.payer ORDER BY cents DESC, MIN(r.id) ASC LIMIT ?`,
    )
    .all(payee.toLowerCase(), sinceUnix, limit) as Supporter[];
}

export function totalsOf(payee: Address): { payments: number; supporters: number; cents: number } {
  const r = db()
    .prepare("SELECT COUNT(*) AS payments, COUNT(DISTINCT payer) AS supporters, COALESCE(SUM(usd_cents), 0) AS cents FROM receipts WHERE payee = ?")
    .get(payee.toLowerCase()) as { payments: number; supporters: number; cents: number };
  return r;
}

export type DealRow = {
  id: number;
  buyer: string;
  seller: string;
  amount: string;
  cancel_by: number;
  release_at: number;
  expires_at: number;
  ref: string;
  memo_hash: string;
  state: "open" | "released" | "refunded";
  receipt_id: number | null;
  opened_at: number;
  tx_hash: string;
  usd_cents: number;
};

export function dealRow(id: number): DealRow | null {
  return (db().prepare("SELECT * FROM deals WHERE id = ?").get(id) as DealRow | undefined) ?? null;
}

export function dealsOf(wallet: Address, side: "buyer" | "seller"): DealRow[] {
  return db().prepare(`SELECT * FROM deals WHERE ${side} = ? ORDER BY id DESC LIMIT 200`).all(wallet.toLowerCase()) as DealRow[];
}
