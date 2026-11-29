import { z } from "zod";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { startSession } from "@/server/session";
import { verifySignIn, walletSessionId } from "@/server/walletlogin";

export const runtime = "nodejs";

const Body = z.object({
  message: z.string().min(40).max(2000),
  signature: z.string().regex(/^0x[0-9a-fA-F]{2,2000}$/),
});

export async function POST(req: Request) {
  return handle(async () => {
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("That sign-in could not be read.");
    const wallet = await verifySignIn(req, b.data.message, b.data.signature as `0x${string}`);
    await startSession(wallet, walletSessionId(wallet));
    return { wallet, kind: "wallet", credentialId: "", x: "0x0", y: "0x0", page: pageByWallet(wallet) };
  });
}
