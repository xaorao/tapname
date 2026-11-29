import { createHash, generateKeyPairSync, sign as cryptoSign, type KeyObject } from "node:crypto";
import { type Hex, bytesToHex, hexToBytes } from "viem";
import { parseDerSignature } from "../src/lib/passkey";
import { type PublicKey, type WebAuthnParts, lowS } from "../src/lib/userop";

/**
 * A P-256 key held in memory that signs in the exact form a browser passkey does.
 * For tests only: it stands in for a device so the server and chain paths can be exercised without a browser.
 */
export class SoftKey {
  readonly publicKey: PublicKey;
  private readonly key: KeyObject;

  constructor(
    private readonly rpId = "localhost",
    private readonly origin = "http://localhost:3210",
  ) {
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = pair.privateKey;
    const jwk = pair.publicKey.export({ format: "jwk" });
    this.publicKey = {
      x: BigInt("0x" + Buffer.from(jwk.x!, "base64url").toString("hex")),
      y: BigInt("0x" + Buffer.from(jwk.y!, "base64url").toString("hex")),
    };
  }

  /** `flags`: 0x05 is present and verified, 0x01 is present only. */
  sign(challenge: Hex, flags = 0x05): WebAuthnParts & { signatureDer: Hex } {
    const clientDataJSON = JSON.stringify({
      type: "webauthn.get",
      challenge: Buffer.from(hexToBytes(challenge)).toString("base64url"),
      origin: this.origin,
      crossOrigin: false,
    });
    const authData = Buffer.concat([createHash("sha256").update(this.rpId).digest(), Buffer.from([flags]), Buffer.alloc(4)]);
    const signed = Buffer.concat([authData, createHash("sha256").update(clientDataJSON).digest()]);
    const der = cryptoSign("sha256", signed, { key: this.key, dsaEncoding: "der" });
    const { r, s } = parseDerSignature(new Uint8Array(der));
    return {
      authenticatorData: bytesToHex(authData),
      clientDataJSON,
      challengeIndex: clientDataJSON.indexOf('"challenge"'),
      typeIndex: clientDataJSON.indexOf('"type"'),
      r,
      s: lowS(s),
      signatureDer: bytesToHex(der),
    };
  }
}
