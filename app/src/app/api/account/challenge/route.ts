import { handle } from "@/server/http";
import { newChallenge } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => ({ challenge: `0x${newChallenge()}` }));
}
