import { giveTrial, trialOffer } from "@/server/float";
import { clientIp, handle } from "@/server/http";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whether the signed-in account can be given money to try one payment. */
export async function GET(req: Request) {
  return handle(async () => trialOffer((await requireSession()).wallet, clientIp(req)));
}

/** Gives it. */
export async function POST(req: Request) {
  return handle(async () => giveTrial((await requireSession()).wallet, clientIp(req)));
}
