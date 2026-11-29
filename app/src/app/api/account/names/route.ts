import { handle } from "@/server/http";
import { ownedNames } from "@/server/names";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The `.qie` names the signed-in account owns on the chain, as bare labels. */
export async function GET() {
  return handle(async () => ({ names: await ownedNames((await requireSession()).wallet) }));
}
