import "server-only";
import { type Address, isAddressEqual } from "viem";
import { type CourseBlock, blockRef } from "@/lib/blocks";
import { ADDR } from "@/lib/config";
import { type LessonState, lessonState } from "@/lib/courses";
import { db, now } from "./db";
import { giftFor } from "./gifts";
import { HttpError } from "./http";
import { syncReceipts } from "./indexer";
import { pageByWallet } from "./pages";

/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
const PRICE_TOLERANCE = 0.95;

/**
 * When a reader bought a course: the time of their first checkout receipt for it worth the price. Null if none.
 * Read from receipts, so access cannot be granted by anything but a payment.
 */
export async function joinedAt(viewer: Address | null, owner: Address, course: CourseBlock): Promise<{ at: number; receiptId: number } | null> {
  if (!viewer) return null;
  await syncReceipts(0).catch(() => undefined);
  // Someone who was given the course joined when it was given to them.
  const gift = giftFor(viewer, owner, course.id);
  if (gift) return { at: gift.at, receiptId: gift.receiptId };
  const r = db()
    .prepare("SELECT id, time FROM receipts WHERE payer = ? AND payee = ? AND ref = ? AND source = ? AND usd_cents >= ? AND id NOT IN (SELECT receipt_id FROM gifts) ORDER BY id LIMIT 1")
    .get(viewer.toLowerCase(), owner.toLowerCase(), blockRef(owner, course.id), ADDR.checkout.toLowerCase(), Math.ceil(course.price * PRICE_TOLERANCE)) as { id: number; time: number } | undefined;
  return r ? { at: r.time, receiptId: r.id } : null;
}

export type Outline = {
  bought: boolean;
  owner: boolean;
  receiptId: number | null;
  students: number;
  done: number;
  lessons: { id: string; title: string; free: boolean; afterDays: number; state: LessonState; done: boolean; ready: boolean }[];
};

/** The course as one reader sees it: every lesson's title, whether it is open to them and why not, and their progress. */
export async function outline(viewer: Address | null, owner: Address, course: CourseBlock): Promise<Outline> {
  const isOwner = !!viewer && isAddressEqual(viewer, owner);
  const joined = isOwner ? null : await joinedAt(viewer, owner, course);
  const doneIds = new Set(
    viewer ? (db().prepare("SELECT lesson_id FROM lesson_done WHERE wallet = ? AND block_id = ? AND reader = ?").all(owner.toLowerCase(), course.id, viewer.toLowerCase()) as { lesson_id: string }[]).map((r) => r.lesson_id) : [],
  );
  const written = new Set((db().prepare("SELECT lesson_id FROM lessons WHERE wallet = ? AND block_id = ? AND body != ''").all(owner.toLowerCase(), course.id) as { lesson_id: string }[]).map((r) => r.lesson_id));
  const students = (
    db()
      .prepare("SELECT COUNT(DISTINCT payer) AS n FROM receipts WHERE payee = ? AND ref = ? AND source = ? AND usd_cents >= ?")
      .get(owner.toLowerCase(), blockRef(owner, course.id), ADDR.checkout.toLowerCase(), Math.ceil(course.price * PRICE_TOLERANCE)) as { n: number }
  ).n;
  const lessons = course.lessons.map((l) => ({ id: l.id, title: l.title, free: l.free, afterDays: l.afterDays, state: lessonState(l, joined?.at ?? null, now(), isOwner), done: doneIds.has(l.id), ready: written.has(l.id) }));
  return { bought: !!joined, owner: isOwner, receiptId: joined?.receiptId ?? null, students, done: lessons.filter((l) => l.done).length, lessons };
}

function find(owner: Address, blockId: string, lessonId: string) {
  const course = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "course" && !b.hidden);
  const lesson = course?.type === "course" ? course.lessons.find((l) => l.id === lessonId) : undefined;
  if (!course || course.type !== "course" || !lesson) throw new HttpError("No such lesson.", 404);
  return { course, lesson };
}

/** The words of a lesson, only for a reader it is open to. */
export async function readLesson(viewer: Address | null, owner: Address, blockId: string, lessonId: string): Promise<{ state: LessonState; body: string | null }> {
  const { course, lesson } = find(owner, blockId, lessonId);
  const isOwner = !!viewer && isAddressEqual(viewer, owner);
  const joined = isOwner || lesson.free ? null : await joinedAt(viewer, owner, course);
  const state = lessonState(lesson, joined?.at ?? null, now(), isOwner);
  if (!state.open) return { state, body: null };
  const r = db().prepare("SELECT body FROM lessons WHERE wallet = ? AND block_id = ? AND lesson_id = ?").get(owner.toLowerCase(), blockId, lessonId) as { body: string } | undefined;
  return { state, body: r?.body ?? "" };
}

export function writeLesson(owner: Address, blockId: string, lessonId: string, body: string) {
  find(owner, blockId, lessonId);
  db()
    .prepare("INSERT INTO lessons (wallet, block_id, lesson_id, body) VALUES (?, ?, ?, ?) ON CONFLICT(wallet, block_id, lesson_id) DO UPDATE SET body = excluded.body")
    .run(owner.toLowerCase(), blockId, lessonId, body);
}

/** A reader ticks a lesson off. Only a lesson that is open to them can be ticked. */
export async function markDone(viewer: Address, owner: Address, blockId: string, lessonId: string, done: boolean) {
  const { state } = await readLesson(viewer, owner, blockId, lessonId);
  if (!state.open) throw new HttpError("That lesson is not open to you yet.", 403);
  if (done) db().prepare("INSERT OR IGNORE INTO lesson_done (wallet, block_id, reader, lesson_id, at) VALUES (?, ?, ?, ?, ?)").run(owner.toLowerCase(), blockId, viewer.toLowerCase(), lessonId, now());
  else db().prepare("DELETE FROM lesson_done WHERE wallet = ? AND block_id = ? AND reader = ? AND lesson_id = ?").run(owner.toLowerCase(), blockId, viewer.toLowerCase(), lessonId);
}
