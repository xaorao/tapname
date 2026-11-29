import "server-only";
import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { env } from "./env";

const b64url = (b: Buffer) => b.toString("base64url");

export type LoginAssertion = {
  authenticatorData: string; // hex
  clientDataJSON: string;
  signatureDer: string; // hex
};

/**
 * Checks a passkey assertion made for signing in: right challenge, right site, the user was verified,
 * and the signature matches the stored public key. Uses Node's own cryptography.
 */
export function verifyAssertion(a: LoginAssertion, expectedChallenge: Buffer, pub: { x: bigint; y: bigint }): string | null {
  let client: { type?: string; challenge?: string; origin?: string };
  try {
    client = JSON.parse(a.clientDataJSON);
  } catch {
    return "unreadable client data";
  }
  if (client.type !== "webauthn.get") return "wrong ceremony type";
  if (client.challenge !== b64url(expectedChallenge)) return "challenge does not match";
  if (!client.origin || !env.origins.includes(client.origin)) return "request came from another site";

  const authData = Buffer.from(a.authenticatorData.replace(/^0x/, ""), "hex");
  if (authData.length < 37) return "authenticator data too short";
  const rpIdHash = createHash("sha256").update(env.rpId).digest();
  if (!authData.subarray(0, 32).equals(rpIdHash)) return "passkey belongs to another site";
  const flags = authData[32];
  if ((flags & 0x01) === 0) return "user was not present";
  if ((flags & 0x04) === 0) return "user was not verified";

  const to32 = (n: bigint) => Buffer.from(n.toString(16).padStart(64, "0"), "hex").toString("base64url");
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: to32(pub.x), y: to32(pub.y) }, format: "jwk" });
  const signed = Buffer.concat([authData, createHash("sha256").update(a.clientDataJSON).digest()]);
  const ok = cryptoVerify("sha256", signed, { key, dsaEncoding: "der" }, Buffer.from(a.signatureDer.replace(/^0x/, ""), "hex"));
  return ok ? null : "signature does not match";
}
