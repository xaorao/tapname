import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Address } from "viem";
import { type Expense, type Transfer, balances, simplify, splitEqually } from "@/lib/split";
import { db, now } from "./db";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { labelFor } from "./labels";
import { createRequest } from "./requests";

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const token = (n: number) => Array.from(randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;
const MAX_MEMBERS = 30;

type GroupRow = { id: string; name: string; secret: string; created_by: string; created_at: number };
type ExpenseRow = { id: number; payer: string; cents: number; title: string; shares: string; created_by: string; created_at: number };

export function createGroup(owner: Address, name: string) {
  const mine = db().prepare("SELECT COUNT(*) AS n FROM group_members WHERE wallet = ?").get(owner.toLowerCase()) as { n: number };
  if (mine.n >= 50) throw new HttpError("You are in 50 groups already.", 429);
  const id = token(10);
  db().prepare("INSERT INTO groups (id, name, secret, created_by, created_at) VALUES (?, ?, ?, ?, ?)").run(id, name, token(16), owner.toLowerCase(), now());
  db().prepare("INSERT INTO group_members (group_id, wallet, joined_at) VALUES (?, ?, ?)").run(id, owner.toLowerCase(), now());
  return id;
}

const groupRow = (id: string) => db().prepare("SELECT * FROM groups WHERE id = ?").get(id) as GroupRow | undefined;
const membersOf = (id: string) => (db().prepare("SELECT wallet FROM group_members WHERE group_id = ? ORDER BY joined_at, rowid").all(id) as { wallet: string }[]).map((r) => r.wallet);

function memberGroup(viewer: Address, id: string) {
  const g = groupRow(id);
  const members = g ? membersOf(id) : [];
  // The same answer whether the group does not exist or the viewer is not in it.
  if (!g || !members.includes(viewer.toLowerCase())) throw new HttpError("No such group.", 404);
  return { g, members };
}

/** Joining needs the secret from the invite link. Without it a group cannot be found, read or joined. */
export function joinGroup(wallet: Address, id: string, secret: string, nick = ""): { name: string } {
  const g = groupRow(id);
  const a = Buffer.from(secret);
  const b = Buffer.from(g?.secret ?? "");
  if (!g || a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError("That invite link does not work.", 404);
  const members = membersOf(id);
  if (!members.includes(wallet.toLowerCase())) {
    if (members.length >= MAX_MEMBERS) throw new HttpError("This group is full.", 409);
    db().prepare("INSERT INTO group_members (group_id, wallet, joined_at, nick) VALUES (?, ?, ?, ?)").run(id, wallet.toLowerCase(), now(), nick);
  } else if (nick) {
    db().prepare("UPDATE group_members SET nick = ? WHERE group_id = ? AND wallet = ?").run(nick, id, wallet.toLowerCase());
  }
  return { name: g.name };
}

/** The name of a group for someone holding its invite link, so they can see what they are joining. */
export function invitePreview(id: string, secret: string): { name: string; members: number } | null {
  const g = groupRow(id);
  const a = Buffer.from(secret);
  const b = Buffer.from(g?.secret ?? "");
  if (!g || a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { name: g.name, members: membersOf(id).length };
}

export function groupsOf(wallet: Address): { id: string; name: string; members: number }[] {
  const rows = db()
    .prepare("SELECT g.id AS id, g.name AS name FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.wallet = ? ORDER BY g.created_at DESC")
    .all(wallet.toLowerCase()) as { id: string; name: string }[];
  return rows.map((r) => ({ ...r, members: membersOf(r.id).length }));
}

/** A member leaves. Only when they are even: nobody can walk away from a debt, or from money owed to them by mistake. */
export async function leaveGroup(viewer: Address, id: string) {
  const { members } = memberGroup(viewer, id);
  await syncReceipts(0).catch(() => undefined);
  const me = viewer.toLowerCase();
  if ((state(id, members).net[me] ?? 0) !== 0) throw new HttpError("Settle up before leaving the group.", 409);
  if (members.length <= 1) throw new HttpError("You are the only one here.", 409);
  db().prepare("DELETE FROM group_members WHERE group_id = ? AND wallet = ?").run(id, me);
}

export type NewExpense = { title: string; cents: number; payer: string; among: string[]; amounts?: Record<string, number> };

/** Records a cost. Any member may add one; the shares must be members and must add up to the cost exactly. */
export function addExpense(viewer: Address, groupId: string, e: NewExpense) {
  const { members } = memberGroup(viewer, groupId);
  const payer = e.payer.toLowerCase();
  const among = [...new Set(e.among.map((a) => a.toLowerCase()))];
  if (!members.includes(payer) || among.length === 0 || among.some((a) => !members.includes(a))) throw new HttpError("Everyone in a cost must be in the group.");
  let shares: Record<string, number>;
  if (e.amounts) {
    shares = Object.fromEntries(among.map((a) => [a, e.amounts![a] ?? e.amounts![Object.keys(e.amounts!).find((k) => k.toLowerCase() === a) ?? ""] ?? 0]));
    if (Object.values(shares).some((c) => !Number.isInteger(c) || c < 0)) throw new HttpError("Each share must be a whole number of cents.");
    const total = Object.values(shares).reduce((x, y) => x + y, 0);
    if (total !== e.cents) throw new HttpError(`The shares add up to $${(total / 100).toFixed(2)}, not $${(e.cents / 100).toFixed(2)}.`);
  } else {
    const parts = splitEqually(e.cents, among.length);
    shares = Object.fromEntries(among.map((a, i) => [a, parts[i]]));
  }
  const count = db().prepare("SELECT COUNT(*) AS n FROM expenses WHERE group_id = ? AND deleted = 0").get(groupId) as { n: number };
  if (count.n >= 2000) throw new HttpError("This group has too many costs. Start a new one.", 429);
  db()
    .prepare("INSERT INTO expenses (group_id, payer, cents, title, shares, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(groupId, payer, e.cents, e.title, JSON.stringify(shares), viewer.toLowerCase(), now());
}

/** Only the member who recorded a cost can remove it. */
export function removeExpense(viewer: Address, groupId: string, expenseId: number) {
  memberGroup(viewer, groupId);
  const r = db().prepare("UPDATE expenses SET deleted = 1 WHERE id = ? AND group_id = ? AND created_by = ? AND deleted = 0").run(expenseId, groupId, viewer.toLowerCase());
  if (r.changes !== 1) throw new HttpError("Only the person who added a cost can remove it.", 403);
}

type SettleRow = { request_id: string; debtor: string; creditor: string; cents: number; created_at: number };

/**
 * Debts that were really paid: a settle-up counts only when the chain shows a payment for it, from the person
 * who owed, to the person owed, worth the amount. Recording "I paid you back" without paying is not possible.
 */
function settledOf(groupId: string) {
  const rows = db()
    .prepare(
      `SELECT s.request_id AS request_id, s.debtor AS debtor, s.creditor AS creditor, s.cents AS cents, r.id AS receipt_id, r.time AS time
       FROM group_settles s JOIN requests q ON q.id = s.request_id AND q.status = 'paid'
       JOIN receipts r ON r.id = q.receipt_id AND r.payer = s.debtor AND r.payee = s.creditor AND r.usd_cents >= s.cents * ?
       WHERE s.group_id = ?`,
    )
    .all(PRICE_TOLERANCE, groupId) as (SettleRow & { receipt_id: number; time: number })[];
  return rows;
}

export type GroupView = {
  id: string;
  name: string;
  invite: string;
  me: string;
  members: { wallet: string; who: string; cents: number }[];
  expenses: { id: number; title: string; cents: number; payer: string; payerWho: string; mine: boolean; myShare: number; at: number }[];
  transfers: (Transfer & { fromWho: string; toWho: string })[];
  paid: { from: string; to: string; cents: number; receiptId: number; at: number }[];
};

/** What members call each other here: the name they gave when joining, or their page name, or a short address. */
function namesIn(groupId: string): (wallet: string) => string {
  const nicks = new Map((db().prepare("SELECT wallet, nick FROM group_members WHERE group_id = ?").all(groupId) as { wallet: string; nick: string }[]).map((r) => [r.wallet, r.nick]));
  return (wallet) => nicks.get(wallet) || labelFor(wallet);
}

function state(groupId: string, members: string[]) {
  const expenses = db().prepare("SELECT * FROM expenses WHERE group_id = ? AND deleted = 0 ORDER BY id DESC").all(groupId) as ExpenseRow[];
  const settled = settledOf(groupId);
  const net = balances(
    members,
    expenses.map((e): Expense => ({ payer: e.payer, cents: e.cents, shares: JSON.parse(e.shares) as Record<string, number> })),
    settled.map((s) => ({ from: s.debtor, to: s.creditor, cents: s.cents })),
  );
  return { expenses, settled, net, transfers: simplify(net) };
}

export async function groupView(viewer: Address, id: string): Promise<GroupView> {
  const { g, members } = memberGroup(viewer, id);
  await syncReceipts(0).catch(() => undefined);
  const s = state(id, members);
  const me = viewer.toLowerCase();
  const labelFor = namesIn(id);
  return {
    id,
    name: g.name,
    invite: `/g/${id}?k=${g.secret}`,
    me,
    members: members.map((w) => ({ wallet: w, who: labelFor(w), cents: s.net[w] ?? 0 })),
    expenses: s.expenses.map((e) => ({
      id: e.id,
      title: e.title,
      cents: e.cents,
      payer: e.payer,
      payerWho: labelFor(e.payer),
      mine: e.created_by === me,
      myShare: (JSON.parse(e.shares) as Record<string, number>)[me] ?? 0,
      at: e.created_at,
    })),
    transfers: s.transfers.map((t) => ({ ...t, fromWho: labelFor(t.from), toWho: labelFor(t.to) })),
    paid: s.settled.map((x) => ({ from: x.debtor === me ? "You" : labelFor(x.debtor), to: x.creditor === me ? "you" : labelFor(x.creditor), cents: x.cents, receiptId: x.receipt_id, at: x.time })),
  };
}

/**
 * Starts paying back: makes a money request from the person owed for exactly what the viewer owes them now.
 * The debt only goes down when that request is paid on the chain.
 */
export async function startSettle(viewer: Address, groupId: string, to: string): Promise<{ path: string; cents: number }> {
  const { g, members } = memberGroup(viewer, groupId);
  await syncReceipts(0).catch(() => undefined);
  const me = viewer.toLowerCase();
  const t = state(groupId, members).transfers.find((x) => x.from === me && x.to === to.toLowerCase());
  if (!t) throw new HttpError("You do not owe that person anything right now.", 409);
  if (t.cents < 50) throw new HttpError("That is under $0.50, too small to send.", 409);
  if (t.cents > 50_000) throw new HttpError("One payment can be at most $500. Pay it in parts from the Send screen.", 409);
  const open = db()
    .prepare(
      `SELECT s.request_id AS id FROM group_settles s JOIN requests q ON q.id = s.request_id AND q.status = 'open'
       WHERE s.group_id = ? AND s.debtor = ? AND s.creditor = ? AND s.cents = ?`,
    )
    .get(groupId, me, t.to, t.cents) as { id: string } | undefined;
  if (open) return { path: `/q/${open.id}`, cents: t.cents };
  const request = createRequest(t.to as Address, t.cents, `Settle up: ${g.name}`.slice(0, 80));
  db().prepare("INSERT INTO group_settles (request_id, group_id, debtor, creditor, cents, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(request.id, groupId, me, t.to, t.cents, now());
  return { path: `/q/${request.id}`, cents: t.cents };
}

/** Every cost and payment of a group as a spreadsheet file. */
export async function groupCsv(viewer: Address, id: string): Promise<{ name: string; csv: string }> {
  const v = await groupView(viewer, id);
  const cell = (x: string | number) => {
    let s = String(x);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [["kind", "when_utc", "what", "from", "to", "usd"]];
  for (const e of v.expenses) rows.push(["cost", new Date(e.at * 1000).toISOString(), e.title, e.payerWho, "", (e.cents / 100).toFixed(2)]);
  for (const p of v.paid) rows.push(["paid back", new Date(p.at * 1000).toISOString(), `receipt ${p.receiptId}`, p.from, p.to, (p.cents / 100).toFixed(2)]);
  return { name: v.name, csv: rows.map((r) => r.map(cell).join(",")).join("\n") + "\n" };
}
