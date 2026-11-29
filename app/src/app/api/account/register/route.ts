import { z } from "zod";
import { registerFirstCredential } from "@/server/accounts";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { startSession } from "@/server/session";

export const runtime = "nodejs";

const body = z.object({
  credentialId: z.string().min(8).max(1024),
  x: z.string().regex(/^0x[0-9a-f]{1,64}$/i),
  y: z.string().regex(/^0x[0-9a-f]{1,64}$/i),
  label: z.string().max(60).default(""),
});

/** Records a brand-new passkey and the account it controls, and signs that browser in. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Malformed passkey details");
    const c = await registerFirstCredential(b.data.credentialId, { x: BigInt(b.data.x), y: BigInt(b.data.y) }, b.data.label);
    await startSession(c.wallet, c.credentialId);
    return { wallet: c.wallet, credentialId: c.credentialId, page: pageByWallet(c.wallet) };
  });
}
