import { membersOf } from "@/server/clubs";
import { handle } from "@/server/http";
import { labelFor } from "@/server/labels";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    return { members: (await membersOf(s.wallet)).map((m) => ({ who: labelFor(m.payer), tierName: m.tierName, until: m.until })) };
  });
}
