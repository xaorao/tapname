import "server-only";
import { type Address, type Hex, getAddress, hashMessage, isAddressEqual, recoverMessageAddress } from "viem";
import { createSiweMessage, parseSiweMessage } from "viem/siwe";
import { publicClient } from "@/lib/chain";
import { CHAIN, PRODUCT } from "@/lib/config";
import { env } from "./env";
import { HttpError } from "./http";
import { consumeChallenge, newChallenge } from "./session";

/** How long a person has to answer the wallet's question. The same as the one-time code behind it. */
const LIFE_SECONDS = 120;

/** A session id for someone signed in with a wallet. It can never collide with a passkey's id. */
export const walletSessionId = (a: Address) => `wallet:${a.toLowerCase()}`;
export const isWalletSession = (credentialId: string) => credentialId.startsWith("wallet:");

/** The site this request came to, if it is one of ours. A sign-in is only ever made for our own address. */
function ourOrigin(req: Request): URL {
  const given = req.headers.get("origin");
  // A browser leaves `Origin` off a same-site read, so fall back to the address the request was sent to.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const match = given ? env.origins.find((o) => o === given) : env.origins.find((o) => new URL(o).host === host);
  if (!match) throw new HttpError("This sign-in was started from another site.", 403);
  return new URL(match);
}

/**
 * The sentence the wallet shows before signing in (the "Sign in with Ethereum" form, EIP-4361). It names our
 * site, the chain, a code that works once and an end time, so a signature made for it is useless anywhere else.
 */
export function signInMessage(req: Request, address: Address): string {
  const origin = ourOrigin(req);
  const now = new Date();
  return createSiweMessage({
    domain: origin.host,
    address: getAddress(address),
    statement: `Sign in to ${PRODUCT.name}. This costs nothing and moves no money.`,
    uri: origin.origin,
    version: "1",
    chainId: CHAIN.id,
    nonce: newChallenge(),
    issuedAt: now,
    expirationTime: new Date(now.getTime() + LIFE_SECONDS * 1000),
  });
}

const ERC1271 = [{ type: "function", name: "isValidSignature", stateMutability: "view", inputs: [{ type: "bytes32" }, { type: "bytes" }], outputs: [{ type: "bytes4" }] }] as const;

/** Who signed: an ordinary wallet key, or a contract wallet that vouches for the signature itself (ERC-1271). */
async function signedBy(address: Address, message: string, signature: Hex): Promise<boolean> {
  try {
    if (isAddressEqual(await recoverMessageAddress({ message, signature }), address)) return true;
  } catch {
    /* not a plain key signature; a contract wallet may still accept it */
  }
  try {
    const code = await publicClient.getCode({ address });
    if (!code || code === "0x") return false;
    const magic = await publicClient.readContract({ address, abi: ERC1271, functionName: "isValidSignature", args: [hashMessage(message), signature] });
    return magic === "0x1626ba7e";
  } catch {
    return false;
  }
}

/**
 * Checks a signed sign-in and returns the wallet that made it. Every field is checked against what we would have
 * written ourselves; the one-time code is spent before the signature is looked at, so a copy can never be reused.
 */
export async function verifySignIn(req: Request, message: string, signature: Hex): Promise<Address> {
  const origin = ourOrigin(req);
  const m = parseSiweMessage(message);
  const bad = new HttpError("That sign-in could not be checked. Try again.", 401);
  if (!m.address || !m.nonce || !m.expirationTime || !m.issuedAt) throw bad;
  if (m.domain !== origin.host || m.uri !== origin.origin || m.version !== "1") throw new HttpError("This sign-in was made for another site.", 401);
  if (m.chainId !== CHAIN.id) throw new HttpError("This sign-in was made for another network.", 401);
  const now = Date.now();
  if (m.expirationTime.getTime() <= now || m.issuedAt.getTime() > now + 60_000) throw new HttpError("That sign-in ran out of time. Try again.", 401);
  if (m.expirationTime.getTime() - m.issuedAt.getTime() > LIFE_SECONDS * 1000) throw bad;
  if (!consumeChallenge(m.nonce)) throw new HttpError("That sign-in was already used or ran out of time. Try again.", 401);
  if (!(await signedBy(m.address, message, signature))) throw new HttpError("That signature is not from this wallet.", 401);
  return getAddress(m.address);
}
