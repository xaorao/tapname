import { z } from "zod";
import { getAddress, isAddress, isAddressEqual } from "viem";
import { markDone, outline, readLesson, writeLesson } from "@/server/courses";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[a-z0-9]{4,16}$/;

/** A course's outline for the viewer, or one lesson's words if that lesson is open to them. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const raw = q.get("owner") ?? "";
    const blockId = q.get("block") ?? "";
    if (!isAddress(raw) || !ID.test(blockId)) throw new HttpError("No such course.", 404);
    const owner = getAddress(raw);
    const s = await getSession();
    const lesson = q.get("lesson");
    if (lesson) {
      if (!ID.test(lesson)) throw new HttpError("No such lesson.", 404);
      // The owner's editor asks for a lesson it has just added, sometimes before the page holding it is saved:
      // that is an empty lesson, not a missing one. Anyone else still gets "No such lesson".
      const isOwner = !!s && isAddressEqual(s.wallet, owner);
      if (isOwner && !pageByWallet(owner)?.blocks.some((b) => b.id === blockId && b.type === "course" && b.lessons.some((l) => l.id === lesson))) {
        return { state: null, body: "" };
      }
      return readLesson(s?.wallet ?? null, owner, blockId, lesson);
    }
    const course = pageByWallet(owner)?.blocks.find((b) => b.id === blockId && b.type === "course");
    // A block the owner has just added may not be saved yet.
    if (!course || course.type !== "course") return { outline: null };
    return { outline: await outline(s?.wallet ?? null, owner, course) };
  });
}

const body = z.union([
  z.object({ blockId: z.string().regex(ID), lessonId: z.string().regex(ID), body: z.string().max(40_000) }),
  z.object({ owner: z.string(), blockId: z.string().regex(ID), lessonId: z.string().regex(ID), done: z.boolean() }),
]);

/** The owner saves a lesson's words, or a reader ticks a lesson off. */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("A lesson can be up to 40,000 characters.");
    if ("body" in b.data) {
      writeLesson(s.wallet, b.data.blockId, b.data.lessonId, b.data.body);
      return { ok: true };
    }
    if (!isAddress(b.data.owner)) throw new HttpError("No such course.", 404);
    await markDone(s.wallet, getAddress(b.data.owner), b.data.blockId, b.data.lessonId, b.data.done);
    return { ok: true };
  });
}
