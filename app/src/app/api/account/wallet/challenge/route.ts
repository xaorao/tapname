import { isAddress } from "viem";
import { handle, HttpError } from "@/server/http";
import { signInMessage } from "@/server/walletlogin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The sentence a wallet must sign to sign in. Made by us, so the wallet never signs words a stranger chose. */
export async function GET(req: Request) {
  return handle(async () => {
    const address = new URL(req.url).searchParams.get("address") ?? "";
    if (!isAddress(address)) throw new HttpError("That is not a wallet address.");
    return { message: signInMessage(req, address) };
  });
}
