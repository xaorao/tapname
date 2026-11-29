import { isWalletSession } from "@/server/walletlogin";
import { z } from "zod";
import { walletAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ownerBytes } from "@/lib/userop";
import { addCredential, credentialsOf, removeCredential } from "@/server/accounts";
import { handle, HttpError } from "@/server/http";
import { requireSession } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const s = await requireSession();
    if (isWalletSession(s.credentialId)) throw new HttpError("This account is a wallet. It has no passkeys to manage.", 409);
    return {
      current: s.credentialId,
      credentials: credentialsOf(s.wallet).map((c) => ({
        credentialId: c.credentialId,
        label: c.label,
        createdAt: c.createdAt,
        owner: ownerBytes(c.publicKey),
      })),
    };
  });
}

const add = z.object({
  credentialId: z.string().min(8).max(1024),
  x: z.string().regex(/^0x[0-9a-f]{1,64}$/i),
  y: z.string().regex(/^0x[0-9a-f]{1,64}$/i),
  label: z.string().max(60).default(""),
});

/**
 * Remembers an extra passkey, so it can be used to sign in. It is recorded only once the chain says that key
 * really is an owner of the account: the record follows the chain, never the other way round.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    if (isWalletSession(s.credentialId)) throw new HttpError("This account is a wallet. It has no passkeys to manage.", 409);
    const b = add.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError("Malformed passkey details");
    const key = { x: BigInt(b.data.x), y: BigInt(b.data.y) };
    const isOwner = await publicClient.readContract({
      address: s.wallet,
      abi: walletAbi,
      functionName: "isOwnerPublicKey",
      args: [`0x${key.x.toString(16).padStart(64, "0")}`, `0x${key.y.toString(16).padStart(64, "0")}`],
    });
    if (!isOwner) throw new HttpError("That key is not one of this account's keys on the chain yet.", 409);
    addCredential(s.wallet, b.data.credentialId, key, b.data.label);
    return { ok: true };
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const s = await requireSession();
    if (isWalletSession(s.credentialId)) throw new HttpError("This account is a wallet. It has no passkeys to manage.", 409);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new HttpError("Which passkey?");
    if (id === s.credentialId) throw new HttpError("You cannot forget the passkey you are signed in with.", 409);
    removeCredential(s.wallet, id);
    return { ok: true };
  });
}
