import "server-only";
import { type Address, type Hex, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { campaignsAbi, escrowAbi, streamsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN, DEPLOY_BLOCK, RPC_URLS } from "@/lib/config";
import { getPrice, weiToCents } from "@/lib/price";
import { db, now } from "./db";
import { env } from "./env";
import { labelFor } from "./labels";
import { movesFromTrace, type TraceCall } from "./trace";

/**
 * Every coin that moved in or out of an account, read from the chain. Each transaction the product took part in is
 * traced once with the node's call tracer and its value transfers are stored; money arriving from outside the product
 * is found through the explorer and traced the same way. See docs/decisions/07-activity.md.
 */

/** A transaction to read. Safe to call for any hash, any number of times. */
export function enqueueTrace(hash: string | null | undefined) {
  if (!hash || !/^0x[0-9a-fA-F]{64}$/.test(hash)) return;
  db().prepare("INSERT OR IGNORE INTO traces (tx_hash, status, attempts) VALUES (?, 'todo', 0)").run(hash.toLowerCase());
}

const TOKENS = [ADDR.qusdc as Address];
const MAX_ATTEMPTS = 5;
const times = new Map<bigint, number>();

async function traceOne(hash: Hex) {
  const d = db();
  try {
    const receipt = await publicClient.getTransactionReceipt({ hash });
    if (!times.has(receipt.blockNumber)) times.set(receipt.blockNumber, Number((await publicClient.getBlock({ blockNumber: receipt.blockNumber })).timestamp));
    const trace = (await publicClient.request({ method: "debug_traceTransaction" as never, params: [hash, { tracer: "callTracer" }] as never })) as TraceCall;
    const moves = movesFromTrace(trace, TOKENS);
    const put = d.prepare("INSERT OR IGNORE INTO moves (tx_hash, idx, sender, receiver, token, amount) VALUES (?, ?, ?, ?, ?, ?)");
    d.exec("BEGIN");
    try {
      for (const m of moves) put.run(hash.toLowerCase(), m.idx, m.from.toLowerCase(), m.to.toLowerCase(), m.token.toLowerCase(), m.amount.toString());
      d.prepare("UPDATE traces SET status = 'done', block = ?, time = ? WHERE tx_hash = ?").run(Number(receipt.blockNumber), times.get(receipt.blockNumber)!, hash.toLowerCase());
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  } catch {
    // not on this chain (yet), or the node was busy: try again on a later run, up to a limit
    d.prepare("UPDATE traces SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= ? THEN 'failed' ELSE 'todo' END WHERE tx_hash = ?").run(MAX_ATTEMPTS, hash.toLowerCase());
  }
}

/** Transactions from before moves were recorded: everything the database already knows, and our contracts' events. */
async function backfill() {
  const d = db();
  if (d.prepare("SELECT 1 FROM kv WHERE k = 'moves.backfilled'").get()) return;
  for (const sql of [
    "SELECT tx_hash AS h FROM receipts",
    "SELECT tx_hash AS h FROM deals",
    "SELECT tx_hash AS h FROM campaigns",
    "SELECT tx_hash AS h FROM streams",
    "SELECT tx_hash AS h FROM relay_log WHERE tx_hash IS NOT NULL",
    "SELECT tx_hash AS h FROM trial_grants",
  ]) for (const { h } of d.prepare(sql).all() as { h: string }[]) enqueueTrace(h);
  // refunds and settlements sent by our keeper left no row of their own: their events point at them
  const head = await publicClient.getBlockNumber();
  for (let from = DEPLOY_BLOCK; from <= head; from += 2_000n) {
    const to = from + 1_999n > head ? head : from + 1_999n;
    const [a, b, c] = await Promise.all([
      publicClient.getContractEvents({ address: ADDR.escrow, abi: escrowAbi, fromBlock: from, toBlock: to }),
      publicClient.getContractEvents({ address: ADDR.campaigns, abi: campaignsAbi, fromBlock: from, toBlock: to }),
      publicClient.getContractEvents({ address: ADDR.streams, abi: streamsAbi, fromBlock: from, toBlock: to }),
    ]);
    for (const l of [...a, ...b, ...c]) enqueueTrace(l.transactionHash);
  }
  d.prepare("INSERT INTO kv (k, v) VALUES ('moves.backfilled', ?) ON CONFLICT(k) DO NOTHING").run(String(now()));
}

/** Whether the explorer describes this chain. A local copy of mainnet has no explorer of its own. */
const EXPLORER = RPC_URLS.some((u) => /127\.0\.0\.1|localhost/.test(u)) ? null : CHAIN.explorer;
const lastAsked = new Map<string, number>();

/** Money sent to the account from outside the product: transactions and token transfers the explorer lists. */
async function fromOutside(wallet: Address): Promise<boolean> {
  if (!EXPLORER) return true;
  const key = wallet.toLowerCase();
  if (Date.now() - (lastAsked.get(key) ?? 0) < 30_000) return true;
  lastAsked.set(key, Date.now());
  try {
    const get = async (path: string) => {
      const r = await fetch(`${EXPLORER}/api/v2/addresses/${wallet}/${path}`, { signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" } });
      if (!r.ok) throw new Error(String(r.status));
      return ((await r.json()) as { items?: Record<string, unknown>[] }).items ?? [];
    };
    const [txs, tokens] = await Promise.all([get("transactions"), get("token-transfers?type=ERC-20")]);
    for (const t of txs) enqueueTrace(t.hash as string);
    for (const t of tokens) enqueueTrace((t.transaction_hash ?? t.tx_hash) as string);
    return true;
  } catch {
    lastAsked.delete(key);
    return false;
  }
}

let running: Promise<void> | null = null;
/** Reads every transaction waiting to be read. Calls made while one run is going share it. */
export function syncMoves(): Promise<void> {
  running ??= (async () => {
    try {
      await backfill().catch(() => undefined);
      const todo = db().prepare("SELECT tx_hash FROM traces WHERE status = 'todo' ORDER BY rowid DESC LIMIT 60").all() as { tx_hash: Hex }[];
      // a few at a time: nodes batch reads, and a busy node turns away a flood
      for (let i = 0; i < todo.length; i += 6) await Promise.all(todo.slice(i, i + 6).map(({ tx_hash }) => traceOne(tx_hash)));
    } finally {
      running = null;
    }
  })();
  return running;
}

export type ActivityKind = "payment" | "released" | "held" | "back" | "pledge" | "stream" | "trial" | "transfer";
export type ActivityRow = {
  tx: string;
  time: number;
  direction: "in" | "out";
  /** "QIE" or "QUSDC" */
  token: string;
  /** Exact, in the token's smallest unit. */
  amount: string;
  /** About how many US cents, at the time for receipts, at today's price otherwise. */
  cents: number | null;
  kind: ActivityKind;
  title: string;
  note?: string;
  href: string;
  /** Money that had already left the account (held, pledged or streamed) reaching its owner: the balance does not move. */
  fromHeld?: boolean;
};

type MoveRow = { tx_hash: string; idx: number; sender: string; receiver: string; token: string; amount: string; time: number };
type Receipt = { id: number; source: string; payer: string; payee: string; token: string; amount: string; fee: string; usd_cents: number; tx_hash: string; time: number };

const OURS: Record<string, { out: string; in: string; kind: ActivityKind; href: string }> = {
  [ADDR.escrow.toLowerCase()]: { out: "Put in a locked box", in: "Came back from a locked box", kind: "held", href: "/app/deals" },
  [ADDR.campaigns.toLowerCase()]: { out: "Pledged to a campaign", in: "Your pledge came back", kind: "pledge", href: "" },
  [ADDR.streams.toLowerCase()]: { out: "Started paying over time", in: "Came back from paying over time", kind: "stream", href: "" },
};

/** The account's activity, newest first: one row per payment, and one per other transaction that moved its money. */
export async function activityOf(wallet: Address, opts: { before?: number; limit?: number } = {}): Promise<{ rows: ActivityRow[]; outsideChecked: boolean }> {
  const me = wallet.toLowerCase();
  const outsideChecked = await fromOutside(wallet);
  await syncMoves().catch(() => undefined);
  const d = db();
  const before = opts.before ?? Number.MAX_SAFE_INTEGER;
  const limit = Math.min(100, opts.limit ?? 30);
  const moves = d
    .prepare(
      `SELECT m.tx_hash, m.idx, m.sender, m.receiver, m.token, m.amount, t.time FROM moves m JOIN traces t ON t.tx_hash = m.tx_hash
       WHERE (m.sender = ? OR m.receiver = ?) AND t.time < ? ORDER BY t.time DESC, m.tx_hash, m.idx LIMIT ?`,
    )
    .all(me, me, before, limit * 8) as MoveRow[];
  const receipts = d
    .prepare("SELECT id, source, payer, payee, token, amount, fee, usd_cents, tx_hash, time FROM receipts WHERE (payer = ? OR payee = ?) AND time < ? ORDER BY time DESC LIMIT ?")
    .all(me, me, before, limit * 2) as Receipt[];
  const noteOf = d.prepare("SELECT body FROM notes WHERE receipt_id = ? AND hidden = 0 AND private = 0");
  const key = env.floatKey();
  const float = key ? privateKeyToAccount(key).address.toLowerCase() : null;
  let price: Awaited<ReturnType<typeof getPrice>> | null = null;
  try {
    price = await getPrice();
  } catch {
    price = null;
  }
  const tokenName = (t: string) => (t === zeroAddress ? "QIE" : "QUSDC");
  const centsFor = (token: string, amount: bigint) => (token === zeroAddress ? (price ? weiToCents(amount, price) : null) : Number(amount / 10_000n));

  const rows: ActivityRow[] = [];
  const byTx = new Map<string, MoveRow[]>();
  for (const m of moves) byTx.set(m.tx_hash, [...(byTx.get(m.tx_hash) ?? []), m]);
  const receiptTx = new Map<string, Receipt[]>();
  for (const r of receipts) receiptTx.set(r.tx_hash.toLowerCase(), [...(receiptTx.get(r.tx_hash.toLowerCase()) ?? []), r]);

  // payments: what the receipt says, with what the payer really spent when the moves show it (a swap pays in QIE)
  for (const [tx, list] of receiptTx) {
    const mine = byTx.get(tx) ?? [];
    for (const r of list) {
      const out = r.payer === me;
      // A receipt written by the escrow, campaign or streams contract pays the owner from money the payer had already
      // put there. The payer's balance moved when it went in, so this line says where it went and moves nothing.
      if (out && r.source !== ADDR.checkout.toLowerCase()) {
        const where = r.source === ADDR.escrow.toLowerCase() ? "from a locked box" : r.source === ADDR.campaigns.toLowerCase() ? "from your pledge" : "over time";
        rows.push({
          tx, time: r.time, direction: "out", token: tokenName(r.token), amount: r.amount, cents: r.usd_cents, kind: "released",
          title: `Paid ${labelFor(r.payee)} ${where}`, href: `/r/${r.id}`, fromHeld: true,
        });
        continue;
      }
      const spent = new Map<string, bigint>();
      if (out) for (const m of mine) if (m.sender === me) spent.set(m.token, (spent.get(m.token) ?? 0n) + BigInt(m.amount));
      const [token, amount] = out && spent.size ? [...spent.entries()][0] : [r.token, out ? BigInt(r.amount) : BigInt(r.amount) - BigInt(r.fee)];
      const body = (noteOf.get(r.id) as { body: string } | undefined)?.body;
      rows.push({
        tx, time: r.time, direction: out ? "out" : "in", token: tokenName(token), amount: amount.toString(), cents: out ? r.usd_cents : Math.round(r.usd_cents * 0.99),
        kind: "payment", title: out ? `Paid ${labelFor(r.payee)}` : `From ${labelFor(r.payer)}`, note: body || undefined, href: `/r/${r.id}`,
      });
    }
  }
  // everything else: net per token for this account, named by the other side
  for (const [tx, list] of byTx) {
    if (receiptTx.has(tx)) continue;
    const net = new Map<string, bigint>();
    const other = new Map<string, bigint>();
    for (const m of list) {
      const amt = BigInt(m.amount);
      if (m.receiver === me) {
        net.set(m.token, (net.get(m.token) ?? 0n) + amt);
        if (m.sender !== me) other.set(m.sender, (other.get(m.sender) ?? 0n) + amt);
      }
      if (m.sender === me) {
        net.set(m.token, (net.get(m.token) ?? 0n) - amt);
        if (m.receiver !== me) other.set(m.receiver, (other.get(m.receiver) ?? 0n) + amt);
      }
    }
    const who = [...other.entries()].sort((a, b) => (b[1] > a[1] ? 1 : -1))[0]?.[0];
    for (const [token, value] of net) {
      if (value === 0n || !who) continue;
      const direction = value > 0n ? "in" : "out";
      const amount = value > 0n ? value : -value;
      const ours = OURS[who];
      const isFloat = float && who === float;
      rows.push({
        tx, time: list[0].time, direction, token: tokenName(token), amount: amount.toString(), cents: centsFor(token, amount),
        kind: ours ? ours.kind : isFloat ? "trial" : "transfer",
        title: ours ? (direction === "out" ? ours.out : ours.in) : isFloat ? (direction === "in" ? "Trial money from Tapname" : "Sent to Tapname's trial fund") : direction === "out" ? `Sent to ${labelFor(who)}` : `From ${labelFor(who)}`,
        href: ours?.href || `${CHAIN.explorer}/tx/${tx}`,
      });
    }
  }
  rows.sort((a, b) => b.time - a.time || (a.tx < b.tx ? -1 : 1));
  return { rows: rows.slice(0, limit), outsideChecked };
}
