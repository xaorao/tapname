import { z } from "zod";
import { handle, HttpError } from "@/server/http";
import { requireSession } from "@/server/session";
import { recentDeliveries, removeWebhook, sendTest, setWebhook, webhookOf } from "@/server/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in account's webhook: where payment events go, the signing secret, and recent deliveries. */
export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    return { webhook: webhookOf(s.wallet), deliveries: recentDeliveries(s.wallet) };
  });
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set"), url: z.string().trim().min(8).max(300) }),
  z.object({ action: z.literal("remove") }),
  z.object({ action: z.literal("test") }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Give a web address that starts with https.");
    if (b.data.action === "set") return { webhook: await setWebhook(s.wallet, b.data.url) };
    if (b.data.action === "remove") {
      removeWebhook(s.wallet);
      return { webhook: null };
    }
    return sendTest(s.wallet);
  });
}
