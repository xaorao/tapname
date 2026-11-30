import { z } from "zod";
import { credentialById } from "@/server/accounts";
import { handle, HttpError } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { startSession, consumeChallenge } from "@/server/session";
import { verifyAssertion } from "@/server/webauthn";

export const runtime = "nodejs";

const body = z.object({
  challenge: z.string().regex(/^0x[0-9a-f]{64}$/),
  credentialId: z.string().min(8).max(1024),
  authenticatorData: z.string().regex(/^0x[0-9a-f]+$/i),
  clientDataJSON: z.string().max(4000),
  signatureDer: z.string().regex(/^0x[0-9a-f]+$/i),
});

/** Signs in with a passkey: the device proves it holds the key by signing a one-time challenge. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Malformed sign-in");
    const hex = b.data.challenge.slice(2);
    if (!consumeChallenge(hex)) throw new HttpError("That sign-in request expired. Please try again.", 401);
    const c = credentialById(b.data.credentialId);
    if (!c) throw new HttpError("This passkey does not open an account here, or it was removed from one. Sign in with another key of your account, or make a new account.", 404);
    const problem = verifyAssertion(b.data, Buffer.from(hex, "hex"), c.publicKey);
    if (problem) throw new HttpError(`Sign-in was refused: ${problem}.`, 401);
    await startSession(c.wallet, c.credentialId);
    return {
      wallet: c.wallet,
      credentialId: c.credentialId,
      x: `0x${c.publicKey.x.toString(16)}`,
      y: `0x${c.publicKey.y.toString(16)}`,
      page: pageByWallet(c.wallet),
    };
  });
}
