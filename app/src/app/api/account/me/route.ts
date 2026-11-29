import { credentialById } from "@/server/accounts";
import { handle } from "@/server/http";
import { pageByWallet } from "@/server/pages";
import { endSession, getSession } from "@/server/session";
import { isWalletSession } from "@/server/walletlogin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const s = await getSession();
    if (!s) return { account: null };
    if (isWalletSession(s.credentialId)) {
      return { account: { wallet: s.wallet, kind: "wallet", credentialId: "", x: "0x0", y: "0x0", page: pageByWallet(s.wallet) } };
    }
    const c = credentialById(s.credentialId);
    if (!c) return { account: null };
    return {
      account: {
        wallet: c.wallet,
        kind: "passkey",
        credentialId: c.credentialId,
        x: `0x${c.publicKey.x.toString(16)}`,
        y: `0x${c.publicKey.y.toString(16)}`,
        page: pageByWallet(c.wallet),
      },
    };
  });
}

export async function DELETE() {
  return handle(async () => {
    await endSession();
    return { ok: true };
  });
}
