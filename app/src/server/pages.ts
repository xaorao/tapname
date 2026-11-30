import "server-only";
import { type Address, isAddressEqual } from "viem";
import { type Block, type PageUpdate, type Theme, blocks as blocksSchema, defaultBlocks } from "@/lib/blocks";
import { handleProblem } from "@/lib/handle";
import { db, now } from "./db";
import { HttpError } from "./http";
import { qieNameOwner } from "./names";

export type Page = {
  handle: string;
  wallet: Address;
  displayName: string;
  bio: string;
  avatar: string;
  theme: Theme;
  blocks: Block[];
  showEarnings: boolean;
  receiveQusdc: boolean;
  listed: boolean;
  autoThanks: string;
  createdAt: number;
};

type Row = {
  handle: string;
  wallet: string;
  display_name: string;
  bio: string;
  avatar: string;
  theme: string;
  blocks: string;
  show_earnings: number;
  receive_qusdc: number;
  listed: number;
  auto_thanks: string;
  created_at: number;
};

function toPage(r: Row): Page {
  const parsed = blocksSchema.safeParse(JSON.parse(r.blocks));
  return {
    handle: r.handle,
    wallet: r.wallet as Address,
    displayName: r.display_name,
    bio: r.bio,
    avatar: r.avatar,
    theme: r.theme as Theme,
    blocks: parsed.success ? parsed.data : [],
    showEarnings: r.show_earnings === 1,
    receiveQusdc: r.receive_qusdc === 1,
    listed: r.listed !== 0,
    autoThanks: r.auto_thanks ?? "",
    createdAt: r.created_at,
  };
}

export function pageByHandle(handle: string): Page | null {
  const r = db().prepare("SELECT * FROM pages WHERE handle = ?").get(handle) as Row | undefined;
  return r ? toPage(r) : null;
}

export function pageByWallet(wallet: Address): Page | null {
  const r = db().prepare("SELECT * FROM pages WHERE wallet = ?").get(wallet.toLowerCase()) as Row | undefined;
  return r ? toPage(r) : null;
}

/**
 * Whether `wallet` may take `handle`. A handle that is also a real `.qie` name can only be taken by the account
 * that owns that name on the chain, so a page can never pose as someone else's name.
 */
export async function handleAvailability(handle: string, wallet?: Address): Promise<{ ok: boolean; reason?: string; ownsName?: boolean }> {
  const problem = handleProblem(handle);
  if (problem) return { ok: false, reason: problem };
  const taken = pageByHandle(handle);
  if (taken) return { ok: false, reason: wallet && isAddressEqual(taken.wallet, wallet) ? "That is already your page's name." : "Someone already has this one." };
  const owner = await qieNameOwner(handle);
  if (owner) {
    if (!wallet || !isAddressEqual(owner, wallet)) {
      return { ok: false, reason: `${handle}.qie is a real name owned by someone else.` };
    }
    return { ok: true, ownsName: true };
  }
  // Only the holder of a real name may carry one of these words: on anyone else it would pass for a trust mark.
  if (/verified|official|qie-?pass/.test(handle)) return { ok: false, reason: "That name could be mistaken for a trust mark. Pick another." };
  return { ok: true, ownsName: false };
}

export async function createPage(wallet: Address, handle: string): Promise<Page> {
  if (pageByWallet(wallet)) throw new HttpError("This account already has a page.", 409);
  const a = await handleAvailability(handle, wallet);
  if (!a.ok) throw new HttpError(a.reason ?? "That name cannot be used.", 409);
  const t = now();
  try {
    db()
      .prepare("INSERT INTO pages (handle, wallet, display_name, theme, blocks, created_at, updated_at) VALUES (?, ?, ?, 'ichigo', ?, ?, ?)")
      .run(handle, wallet.toLowerCase(), handle, JSON.stringify(defaultBlocks()), t, t);
  } catch {
    throw new HttpError("Someone took that name a moment ago.", 409);
  }
  return pageByHandle(handle)!;
}

/**
 * True for a display name dressed up as one of our trust marks ("real name", "Verified person", a tick). The marks
 * are earned on the chain or from QIE; a name that imitates one would lend a stranger trust they do not have.
 */
export function claimsAMark(name: string): boolean {
  const plain = name.normalize("NFKC").toLowerCase();
  return /verified|qie\s*pass|real\s*name|official/.test(plain) || /[\u2713\u2714\u2705\u2611\u{1F5F8}\u{1F5F9}]/u.test(name);
}

/** Changes only the fields given, so one screen saving its own field can never overwrite another screen's work. */
export function updatePage(wallet: Address, u: Partial<PageUpdate>): Page {
  const current = pageByWallet(wallet);
  if (!current) throw new HttpError("You do not have a page yet.", 404);
  if (u.displayName !== undefined && claimsAMark(u.displayName)) {
    throw new HttpError("A name cannot say it is verified or carry a tick. Those marks are given by the chain and by QIE, not typed.", 400);
  }
  const next = {
    displayName: u.displayName ?? current.displayName,
    bio: u.bio ?? current.bio,
    theme: u.theme ?? current.theme,
    blocks: u.blocks ?? current.blocks,
    showEarnings: u.showEarnings ?? current.showEarnings,
    receiveQusdc: u.receiveQusdc ?? current.receiveQusdc,
    listed: u.listed ?? current.listed,
    autoThanks: u.autoThanks ?? current.autoThanks,
  };
  db()
    .prepare("UPDATE pages SET display_name = ?, bio = ?, theme = ?, blocks = ?, show_earnings = ?, receive_qusdc = ?, listed = ?, auto_thanks = ?, updated_at = ? WHERE wallet = ?")
    .run(next.displayName, next.bio, next.theme, JSON.stringify(next.blocks), next.showEarnings ? 1 : 0, next.receiveQusdc ? 1 : 0, next.listed ? 1 : 0, next.autoThanks, now(), wallet.toLowerCase());
  // When each block first went public, so followers can be shown what is new.
  const seen = db().prepare("INSERT OR IGNORE INTO block_times (wallet, block_id, first_seen) VALUES (?, ?, ?)");
  for (const b of next.blocks) if (!b.hidden) seen.run(wallet.toLowerCase(), b.id, now());
  return pageByWallet(wallet)!;
}

/**
 * Moves a page to a `.qie` name its account owns on the chain. This is how a page earns the real-name mark:
 * the name must resolve to the account right now, so nobody can take a name that is not theirs.
 */
export async function adoptName(wallet: Address, label: string): Promise<Page> {
  const current = pageByWallet(wallet);
  if (!current) throw new HttpError("You do not have a page yet.", 404);
  const problem = handleProblem(label);
  if (problem) throw new HttpError(problem);
  const owner = await qieNameOwner(label);
  if (!owner) throw new HttpError(`${label}.qie does not exist on the QIE chain.`, 404);
  if (!isAddressEqual(owner, wallet)) {
    throw new HttpError(`${label}.qie belongs to another address. Move it to your account address first, then try again.`, 409);
  }
  if (current.handle === label) return current;
  const taken = pageByHandle(label);
  if (taken) {
    // Someone held this handle before the name's real owner arrived. The owner of the name wins it.
    db().prepare("UPDATE pages SET handle = ?, updated_at = ? WHERE handle = ?").run(`${label}-${taken.wallet.slice(2, 8)}`, now(), label);
  }
  db().prepare("UPDATE pages SET handle = ?, updated_at = ? WHERE wallet = ?").run(label, now(), wallet.toLowerCase());
  return pageByWallet(wallet)!;
}

/**
 * Moves the account's page to another free name, under the same rules as claiming one. The page, its money and its
 * history stay with the account; links and codes that use the old name stop working, and the old name becomes free.
 */
export async function renamePage(wallet: Address, handle: string): Promise<Page> {
  const current = pageByWallet(wallet);
  if (!current) throw new HttpError("You do not have a page yet.", 404);
  if (current.handle === handle) return current;
  const a = await handleAvailability(handle, wallet);
  if (!a.ok) throw new HttpError(a.reason ?? "That name cannot be used.", 409);
  if (a.ownsName) return adoptName(wallet, handle);
  try {
    db().prepare("UPDATE pages SET handle = ?, updated_at = ? WHERE wallet = ?").run(handle, now(), wallet.toLowerCase());
  } catch {
    throw new HttpError("Someone took that name a moment ago.", 409);
  }
  return pageByWallet(wallet)!;
}
