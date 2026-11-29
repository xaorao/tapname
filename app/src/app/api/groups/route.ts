import { z } from "zod";
import { addExpense, createGroup, groupCsv, groupView, groupsOf, joinGroup, leaveGroup, removeExpense, startSettle } from "@/server/groups";
import { handle, HttpError } from "@/server/http";
import { getSession, requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID = /^[a-z0-9]{10}$/;

/** The signed-in account's groups, one group in full, or one group as a file. Only members can read a group. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  if (q.get("what") === "csv") {
    const s = await getSession();
    if (!s) return new Response("Please sign in first.", { status: 401 });
    if (!ID.test(id)) return new Response("No such group.", { status: 404 });
    try {
      const f = await groupCsv(s.wallet, id);
      const name = f.name.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "group";
      return new Response(f.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" } });
    } catch {
      return new Response("No such group.", { status: 404 });
    }
  }
  return handle(async () => {
    const s = await requireSession();
    if (!id) return { groups: groupsOf(s.wallet) };
    if (!ID.test(id)) throw new HttpError("No such group.", 404);
    return { group: await groupView(s.wallet, id) };
  });
}

const wallet = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const cents = z.number().int().min(1).max(10_000_00);
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(1).max(40) }),
  z.object({ action: z.literal("join"), id: z.string().regex(ID), secret: z.string().max(40), nick: z.string().trim().max(20).regex(/^[^<>"\n\r]*$/).default("") }),
  z.object({
    action: z.literal("expense"),
    id: z.string().regex(ID),
    title: z.string().trim().min(1).max(60),
    cents,
    payer: wallet,
    among: z.array(wallet).min(1).max(30),
    amounts: z.record(wallet, z.number().int().min(0).max(10_000_00)).optional(),
  }),
  z.object({ action: z.literal("remove"), id: z.string().regex(ID), expenseId: z.number().int().positive() }),
  z.object({ action: z.literal("settle"), id: z.string().regex(ID), to: wallet }),
  z.object({ action: z.literal("leave"), id: z.string().regex(ID) }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Check the name, the amount and who shares it.");
    const d = b.data;
    if (d.action === "create") return { id: createGroup(s.wallet, d.name) };
    if (d.action === "join") return joinGroup(s.wallet, d.id, d.secret, d.nick);
    if (d.action === "expense") {
      addExpense(s.wallet, d.id, { title: d.title, cents: d.cents, payer: d.payer, among: d.among, amounts: d.amounts });
      return { ok: true };
    }
    if (d.action === "remove") {
      removeExpense(s.wallet, d.id, d.expenseId);
      return { ok: true };
    }
    if (d.action === "leave") {
      await leaveGroup(s.wallet, d.id);
      return { ok: true };
    }
    return startSettle(s.wallet, d.id, d.to);
  });
}
