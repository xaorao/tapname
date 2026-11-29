import "server-only";
import type { Address } from "viem";
import { campaignsAbi } from "@/lib/abi";
import { type CampaignBlock, blockRef, rewardFor } from "@/lib/blocks";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { db } from "./db";
import { labelFor } from "./labels";
import { keeperWrite } from "./relayer";

type Row = { id: number; creator: string; goal: string; ends_at: number; ref: string; cancelled: number; created_at: number };
type PledgeRow = { backer: string; amount: string; state: "open" | "settled" | "refunded"; receipt_id: number | null };

export type CampaignView = {
  id: number;
  /** In QIE wei, as text. */
  goal: string;
  raised: string;
  backers: number;
  endsAt: number;
  /** "funding" until the end time; then "succeeded" or "failed". A cancelled campaign is "failed" at once. */
  outcome: "funding" | "succeeded" | "failed";
  cancelled: boolean;
  /** What the viewer pledged, and what became of it. */
  mine: { amount: string; state: PledgeRow["state"]; receiptId: number | null; reward: string | null } | null;
  list: { who: string; amount: string; state: PledgeRow["state"]; reward: string | null }[];
  /** Each reward with how many backers have it. A reward with a limit is full when that many have it. */
  rewards: { amount: number; title: string; limit: number; taken: number; full: boolean }[];
  /** Pledges still waiting to be sent on or back after the end. */
  waiting: number;
};

/** The campaign an owner started for a block: the newest one made by their account with that block's reference. */
export function campaignRow(owner: Address, blockId: string): Row | null {
  const r = db().prepare("SELECT * FROM campaigns WHERE creator = ? AND ref = ? ORDER BY id DESC LIMIT 1").get(owner.toLowerCase(), blockRef(owner, blockId)) as Row | undefined;
  return r ?? null;
}

/**
 * A campaign as indexed from the chain. The outcome follows the contract's own rule; the time used is the newest
 * block's, not this server's clock, so the page never says "succeeded" before the chain would agree.
 */
export async function campaignView(owner: Address, block: CampaignBlock, viewer: Address | null): Promise<CampaignView | null> {
  const c = campaignRow(owner, block.id);
  if (!c) return null;
  const pledges = db().prepare("SELECT backer, amount, state, receipt_id FROM pledges WHERE campaign_id = ? ORDER BY rowid DESC").all(c.id) as PledgeRow[];
  const raised = pledges.reduce((n, p) => n + BigInt(p.amount), 0n);
  const chainNow = Number((await publicClient.getBlock()).timestamp);
  const over = chainNow >= c.ends_at;
  const outcome = c.cancelled ? "failed" : !over ? "funding" : raised >= BigInt(c.goal) ? "succeeded" : "failed";
  const me = viewer ? pledges.find((p) => p.backer === viewer.toLowerCase()) : undefined;
  const tier = (p: PledgeRow) => rewardFor(BigInt(p.amount), BigInt(c.goal), block.goal, block.rewards);
  const title = (p: PledgeRow) => block.rewards[tier(p)]?.title ?? null;
  // A refunded pledge holds no reward; open and settled ones do.
  const holding = pledges.filter((p) => p.state !== "refunded").map(tier);
  const rewards = block.rewards.map((r, i) => {
    const taken = holding.filter((t) => t === i).length;
    return { ...r, taken, full: r.limit > 0 && taken >= r.limit };
  });
  return {
    id: c.id,
    goal: c.goal,
    raised: raised.toString(),
    backers: pledges.length,
    endsAt: c.ends_at,
    outcome,
    cancelled: !!c.cancelled,
    mine: me ? { amount: me.amount, state: me.state, receiptId: me.receipt_id, reward: title(me) } : null,
    list: pledges.slice(0, 200).map((p) => ({ who: labelFor(p.backer), amount: p.amount, state: p.state, reward: title(p) })),
    rewards,
    waiting: outcome === "funding" ? 0 : pledges.filter((p) => p.state === "open").length,
  };
}

let keeping = false;
const PER_CALL = 10;
const PER_RUN = 40;

/**
 * Sends finished campaigns' pledges where they belong, so no backer or creator has to ask. Anyone may make these
 * calls and they can only pay a pledge to the creator of a funded campaign or back to the backer of a failed one,
 * so doing it from the server gives the server no power over the money: it only pays the gas.
 */
export async function keepCampaigns() {
  if (keeping) return;
  keeping = true;
  try {
    const due = db()
      .prepare(
        `SELECT c.id AS id FROM campaigns c WHERE (c.cancelled = 1 OR c.ends_at <= CAST(strftime('%s','now') AS INTEGER))
         AND EXISTS (SELECT 1 FROM pledges p WHERE p.campaign_id = c.id AND p.state = 'open') ORDER BY c.id LIMIT 5`,
      )
      .all() as { id: number }[];
    let sent = 0;
    for (const { id } of due) {
      // The chain decides the outcome, not the copy in our database.
      const outcome = await publicClient.readContract({ address: ADDR.campaigns, abi: campaignsAbi, functionName: "outcome", args: [BigInt(id)] });
      if (outcome === 0) continue;
      const open = (db().prepare("SELECT backer FROM pledges WHERE campaign_id = ? AND state = 'open' LIMIT ?").all(id, PER_RUN - sent) as { backer: string }[]).map((p) => p.backer as Address);
      if (outcome === 1) {
        for (let i = 0; i < open.length; i += PER_CALL) {
          const chunk = open.slice(i, i + PER_CALL);
          await keeperWrite({ address: ADDR.campaigns, abi: campaignsAbi, functionName: "settleMany", args: [BigInt(id), chunk], gas: 400_000n + 300_000n * BigInt(chunk.length), type: "legacy" } as never);
          sent += chunk.length;
        }
      } else {
        for (const backer of open) {
          await keeperWrite({ address: ADDR.campaigns, abi: campaignsAbi, functionName: "refund", args: [BigInt(id), backer], gas: 450_000n, type: "legacy" } as never);
          sent += 1;
        }
      }
      if (sent >= PER_RUN) break;
    }
    // Read our own transactions back in, so the pages show the result without waiting for another visitor.
    if (sent > 0) void import("./indexer").then((m) => m.syncReceipts(0)).catch(() => undefined);
  } catch {
    // Left for the next run: every call here can be made again safely, and anyone else can make it too.
  } finally {
    keeping = false;
  }
}
