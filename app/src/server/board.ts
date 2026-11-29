import "server-only";
import { type Address, isAddressEqual } from "viem";
import type { BoardBlock, PostBlock } from "@/lib/blocks";
import { type Gate, canRead } from "./clubs";
import { db, now } from "./db";
import { HttpError } from "./http";
import { labelFor } from "./labels";
import { type Page, pageByWallet } from "./pages";

const PER_HOUR = 20;
const MAX_THREADS = 100;

type Row = { id: number; author: string; body: string; parent_id: number | null; pinned: number; created_at: number };

export type Message = { id: number; who: string; mine: boolean; byOwner: boolean; body: string; at: number };
export type Thread = Message & { pinned: boolean; replies: Message[] };
export type BoardView = { gate: Gate; owner: boolean; signedIn: boolean; threads: Thread[] };

function find(owner: Address, blockId: string): { page: Page; board: BoardBlock } {
  const page = pageByWallet(owner);
  const board = page?.blocks.find((b) => b.id === blockId && b.type === "board" && !b.hidden);
  if (!page || !board || board.type !== "board") throw new HttpError("No such board.", 404);
  return { page, board };
}

/** Who may read and write a board is decided exactly like a post's audience: everyone, a supporter level, or a club seat. */
const gateOf = (viewer: Address | null, page: Page, board: BoardBlock) =>
  canRead(viewer, page, { id: board.id, type: "post", title: board.title, preview: "", audience: board.audience, hidden: false } satisfies PostBlock);

/** A board as one viewer sees it. Someone it is closed to gets the reason and no messages at all. */
export async function boardView(viewer: Address | null, owner: Address, blockId: string): Promise<BoardView> {
  const { page, board } = find(owner, blockId);
  const gate = await gateOf(viewer, page, board);
  const isOwner = !!viewer && isAddressEqual(viewer, owner);
  if (!gate.allowed) return { gate, owner: false, signedIn: !!viewer, threads: [] };
  const rows = db()
    .prepare("SELECT id, author, body, parent_id, pinned, created_at FROM board_posts WHERE wallet = ? AND block_id = ? AND removed = 0 ORDER BY id")
    .all(owner.toLowerCase(), blockId) as Row[];
  const me = viewer?.toLowerCase();
  const message = (r: Row): Message => ({ id: r.id, who: labelFor(r.author), mine: r.author === me, byOwner: r.author === owner.toLowerCase(), body: r.body, at: r.created_at });
  const threads = rows
    .filter((r) => r.parent_id === null)
    .map((r) => ({ ...message(r), pinned: !!r.pinned, replies: rows.filter((x) => x.parent_id === r.id).map(message) }))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.id - a.id)
    .slice(0, MAX_THREADS);
  return { gate, owner: isOwner, signedIn: !!viewer, threads };
}

/** Writes a message or a reply. Only someone the board is open to may write, and not too fast. */
export async function writeMessage(author: Address, owner: Address, blockId: string, body: string, parentId: number | null) {
  const { page, board } = find(owner, blockId);
  const gate = await gateOf(author, page, board);
  if (!gate.allowed) throw new HttpError("This board is not open to you.", 403);
  const recent = db().prepare("SELECT COUNT(*) AS n FROM board_posts WHERE author = ? AND created_at > ?").get(author.toLowerCase(), now() - 3600) as { n: number };
  if (recent.n >= PER_HOUR) throw new HttpError("That is a lot of messages. Try again in a while.", 429);
  if (parentId !== null) {
    const parent = db().prepare("SELECT parent_id FROM board_posts WHERE id = ? AND wallet = ? AND block_id = ? AND removed = 0").get(parentId, owner.toLowerCase(), blockId) as { parent_id: number | null } | undefined;
    if (!parent || parent.parent_id !== null) throw new HttpError("That message is not there to reply to.", 404);
  }
  db().prepare("INSERT INTO board_posts (wallet, block_id, author, body, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(owner.toLowerCase(), blockId, author.toLowerCase(), body, parentId, now());
}

/** The author or the board's owner removes a message. Removing a message hides its replies with it. */
export function removeMessage(viewer: Address, owner: Address, blockId: string, id: number) {
  find(owner, blockId);
  const r = db().prepare("SELECT author FROM board_posts WHERE id = ? AND wallet = ? AND block_id = ? AND removed = 0").get(id, owner.toLowerCase(), blockId) as { author: string } | undefined;
  if (!r) throw new HttpError("That message is not there.", 404);
  if (r.author !== viewer.toLowerCase() && !isAddressEqual(viewer, owner)) throw new HttpError("Only its writer or the board's owner can remove a message.", 403);
  db().prepare("UPDATE board_posts SET removed = 1 WHERE (id = ? OR parent_id = ?) AND wallet = ? AND block_id = ?").run(id, id, owner.toLowerCase(), blockId);
}

/** Only the owner pins. */
export function pinMessage(viewer: Address, owner: Address, blockId: string, id: number, pinned: boolean) {
  find(owner, blockId);
  if (!isAddressEqual(viewer, owner)) throw new HttpError("Only the board's owner can pin.", 403);
  const r = db().prepare("UPDATE board_posts SET pinned = ? WHERE id = ? AND wallet = ? AND block_id = ? AND parent_id IS NULL AND removed = 0").run(pinned ? 1 : 0, id, owner.toLowerCase(), blockId);
  if (r.changes !== 1) throw new HttpError("That message is not there.", 404);
}
