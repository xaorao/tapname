import "server-only";
import type { Address } from "viem";
import { type AskBlock, type Block, type BookingBlock, blockRef, slotRef, stageRef } from "@/lib/blocks";
import { escrowAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { db, now } from "./db";
import { HttpError } from "./http";
import { type DealRow, dealRow, dealsOf, syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { pageByWallet } from "./pages";
import { fileById, readStoredFile } from "./products";
import { keeperWrite } from "./relayer";

/** What an escrow deal was for, found by matching its reference against the seller's page as it is now. */
export type About =
  | { kind: "booking"; blockId: string; title: string; slot: string; minutes: number }
  | { kind: "ask"; blockId: string; title: string }
  | { kind: "unknown"; title: string };

export function aboutDeal(seller: Address, ref: string): About {
  const blocks: Block[] = pageByWallet(seller)?.blocks ?? [];
  for (const b of blocks) {
    if (b.type === "ask" && blockRef(seller, b.id) === ref) return { kind: "ask", blockId: b.id, title: b.title };
    if (b.type === "commission") {
      // each step of a commission is delivered and released like a paid question
      const i = b.stages.findIndex((_, k) => stageRef(seller, b.id, k) === ref);
      if (i >= 0) return { kind: "ask", blockId: b.id, title: `${b.title} · step ${i + 1} of ${b.stages.length}: ${b.stages[i].title}` };
    }
    if (b.type === "booking") {
      const slot = b.slots.find((s) => slotRef(seller, b.id, s) === ref);
      if (slot) return { kind: "booking", blockId: b.id, title: b.title, slot, minutes: b.minutes };
    }
  }
  return { kind: "unknown", title: "Something no longer listed" };
}

export type DealView = {
  id: number;
  side: "buyer" | "seller";
  other: string;
  about: About;
  cents: number;
  amount: string;
  state: DealRow["state"];
  cancelBy: number;
  releaseAt: number;
  expiresAt: number;
  receiptId: number | null;
  /** What the buyer wrote when paying. Seen by both sides. */
  question: string;
  /** The seller's answer. The buyer sees it only once the seller has been paid. */
  answer: string | null;
  answered: boolean;
  /** A file delivered with the answer. Its name is shown once the answer is; the file itself is fetched separately. */
  file: { name: string; size: number } | null;
};

/** The brief written with another deal opened in the same payment, by the same buyer, to the same seller. */
function sharedBrief(d: DealRow): string {
  if (!d.tx_hash) return "";
  const r = db()
    .prepare(
      `SELECT n.question FROM deals o JOIN deal_notes n ON n.deal_id = o.id
       WHERE o.tx_hash = ? AND o.buyer = ? AND o.seller = ? AND o.id != ? AND n.question != '' ORDER BY o.id LIMIT 1`,
    )
    .get(d.tx_hash, d.buyer, d.seller, d.id) as { question: string } | undefined;
  return r?.question ?? "";
}

function view(d: DealRow, side: "buyer" | "seller"): DealView {
  const note = db().prepare("SELECT question, answer, answered_at, file_id FROM deal_notes WHERE deal_id = ?").get(d.id) as { question: string; answer: string; answered_at: number; file_id: string | null } | undefined;
  const canSee = !!note && note.answered_at > 0 && (side === "seller" || d.state === "released");
  const file = canSee && note!.file_id ? fileById(note!.file_id) : null;
  const answered = !!note && note.answered_at > 0;
  return {
    id: d.id,
    side,
    other: labelFor(side === "buyer" ? d.seller : d.buyer),
    about: aboutDeal(d.seller as Address, d.ref),
    cents: d.usd_cents,
    amount: d.amount,
    state: d.state,
    cancelBy: d.cancel_by,
    releaseAt: d.release_at,
    expiresAt: d.expires_at,
    receiptId: d.receipt_id,
    // the steps of one commission are opened together; the brief is written once and belongs to every step
    question: note?.question || sharedBrief(d),
    // The answer is the thing being paid for: the seller always sees their own; the buyer, only after paying out.
    answer: answered && (side === "seller" || d.state === "released") ? note!.answer : null,
    answered,
    file: file ? { name: file.name, size: file.size } : null,
  };
}

export async function myDeals(wallet: Address): Promise<{ buying: DealView[]; selling: DealView[] }> {
  await syncReceipts(0).catch(() => undefined);
  return { buying: dealsOf(wallet, "buyer").map((d) => view(d, "buyer")), selling: dealsOf(wallet, "seller").map((d) => view(d, "seller")) };
}

/** The seller writes the answer to a paid question. It stays hidden from the buyer until they release the payment. */
export async function answerDeal(seller: Address, dealId: number, answer: string, fileId?: string) {
  await syncReceipts(0).catch(() => undefined);
  const d = dealRow(dealId);
  if (!d || d.seller !== seller.toLowerCase()) throw new HttpError("That is not a question for you.", 403);
  if (d.state !== "open") throw new HttpError("This question is already settled.", 409);
  if (d.expires_at <= now()) throw new HttpError("The time to answer has passed. The buyer can take their money back.", 409);
  if (fileId) {
    const f = fileById(fileId);
    if (!f || f.wallet !== seller.toLowerCase()) throw new HttpError("Upload the file first.", 400);
  }
  db()
    .prepare(
      `INSERT INTO deal_notes (deal_id, memo_hash, answer, answered_at, file_id) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(deal_id) DO UPDATE SET answer = excluded.answer, answered_at = excluded.answered_at, file_id = COALESCE(excluded.file_id, deal_notes.file_id)`,
    )
    .run(dealId, d.memo_hash, answer, now(), fileId ?? null);
}

/** Start times of a booking block that nobody holds: not booked, not already past. */
export async function freeSlots(owner: Address, b: BookingBlock, lead = 3600): Promise<string[]> {
  await syncReceipts(0).catch(() => undefined);
  const at = now() + lead;
  return b.slots
    .filter((s) => Date.parse(s) / 1000 > at)
    .filter((s) => {
      const held = db().prepare("SELECT COUNT(*) AS n FROM deals WHERE seller = ? AND ref = ? AND state != 'refunded'").get(owner.toLowerCase(), slotRef(owner, b.id, s)) as { n: number };
      // a time taken with a session from a package is taken too
      const byPack = db().prepare("SELECT COUNT(*) AS n FROM pack_bookings WHERE wallet = ? AND block_id = ? AND slot = ?").get(owner.toLowerCase(), b.id, s) as { n: number };
      return held.n === 0 && byPack.n === 0;
    })
    .sort();
}

export function openQuestions(owner: Address, b: AskBlock): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM deals WHERE seller = ? AND ref = ? AND state = 'open'").get(owner.toLowerCase(), blockRef(owner, b.id)) as { n: number }).n;
}

/** The file delivered with an answer: for the seller always, for the buyer only after the seller has been paid. */
export async function dealFile(viewer: Address, dealId: number): Promise<{ name: string; bytes: Buffer }> {
  await syncReceipts(0).catch(() => undefined);
  const d = dealRow(dealId);
  const v = viewer.toLowerCase();
  if (!d || (d.seller !== v && d.buyer !== v)) throw new HttpError("No such file.", 404);
  if (d.buyer === v && d.state !== "released") throw new HttpError("Release the payment to get the file.", 403);
  const note = db().prepare("SELECT file_id FROM deal_notes WHERE deal_id = ? AND answered_at > 0").get(dealId) as { file_id: string | null } | undefined;
  const f = note?.file_id ? fileById(note.file_id) : null;
  if (!f) throw new HttpError("No such file.", 404);
  return { name: f.name, bytes: await readStoredFile(f.id) };
}

let keeping = false;

/**
 * Settles deals whose clock has already decided them, so nobody has to remember to press a button: a deal past its
 * release time is paid to its seller, and a deal past its expiry goes back to its buyer. Both calls are open to
 * anyone and each can only pay that one person, so the server gains no power by making them.
 */
export async function keepDeals() {
  if (keeping) return;
  keeping = true;
  try {
    const t = now();
    const due = db()
      .prepare("SELECT id, release_at, expires_at FROM deals WHERE state = 'open' AND ((release_at > 0 AND release_at <= ?) OR expires_at <= ?) ORDER BY id LIMIT 10")
      .all(t, t) as { id: number; release_at: number; expires_at: number }[];
    let sent = 0;
    for (const d of due) {
      const functionName = d.expires_at <= t ? "expire" : "claim";
      // A seller whose address refuses money makes `claim` fail. Skip it; at the expiry the buyer is refunded.
      const ok = await publicClient.simulateContract({ address: ADDR.escrow, abi: escrowAbi, functionName, args: [BigInt(d.id)] }).then(() => true, () => false);
      if (!ok) continue;
      await keeperWrite({ address: ADDR.escrow, abi: escrowAbi, functionName, args: [BigInt(d.id)], gas: 650_000n, type: "legacy" } as never);
      sent += 1;
    }
    if (sent > 0) void import("./indexer").then((m) => m.syncReceipts(0)).catch(() => undefined);
  } catch {
    // Left for the next run; the seller, the buyer, or anyone can also make these calls.
  } finally {
    keeping = false;
  }
}
