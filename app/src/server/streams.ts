import "server-only";
import type { Address } from "viem";
import { streamsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { db } from "./db";
import { labelFor, slugOf } from "./labels";
import { keeperWrite } from "./relayer";

type Row = { id: number; sender: string; payee: string; total: string; paid: string; start_at: number; end_at: number; stopped: number };

export type StreamView = {
  id: number;
  /** Whether the viewer is sending this stream or receiving it. */
  side: "sending" | "receiving";
  other: string;
  otherSlug: string | null;
  /** In QIE wei, as text. `total` is what the receiver gets in all; after a stop it is what was earned. */
  total: string;
  paid: string;
  startAt: number;
  endAt: number;
  stopped: boolean;
};

/** The streams an account sends and receives, newest first, as indexed from the chain. */
export function streamsOf(viewer: Address): StreamView[] {
  const me = viewer.toLowerCase();
  const rows = db().prepare("SELECT * FROM streams WHERE sender = ? OR payee = ? ORDER BY id DESC LIMIT 100").all(me, me) as Row[];
  return rows.map((r) => {
    const side = r.sender === me ? "sending" : "receiving";
    const other = side === "sending" ? r.payee : r.sender;
    return { id: r.id, side, other: labelFor(other), otherSlug: slugOf(other), total: r.total, paid: r.paid, startAt: r.start_at, endAt: r.end_at, stopped: !!r.stopped };
  });
}

let keeping = false;

/**
 * Pays out streams that have finished, so the receiver gets the whole amount without pressing anything.
 * `claim` is open to anyone and only ever pays the receiver, so the server gains no power by calling it.
 */
export async function keepStreams() {
  if (keeping) return;
  keeping = true;
  try {
    const due = db()
      .prepare("SELECT id FROM streams WHERE stopped = 0 AND end_at <= CAST(strftime('%s','now') AS INTEGER) AND paid != total ORDER BY id LIMIT 10")
      .all() as { id: number }[];
    let sent = 0;
    for (const { id } of due) {
      const claimable = await publicClient.readContract({ address: ADDR.streams, abi: streamsAbi, functionName: "claimable", args: [BigInt(id)] });
      if (claimable === 0n) continue;
      await keeperWrite({ address: ADDR.streams, abi: streamsAbi, functionName: "claim", args: [BigInt(id)], gas: 650_000n, type: "legacy" } as never);
      sent += 1;
    }
    if (sent > 0) void import("./indexer").then((m) => m.syncReceipts(0)).catch(() => undefined);
  } catch {
    // Left for the next run; the receiver, or anyone, can also claim.
  } finally {
    keeping = false;
  }
}
