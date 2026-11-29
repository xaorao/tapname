
import { type Hex, bytesToHex, hexToBytes } from "viem";
import { PRODUCT } from "./config";
import { type PublicKey, type WebAuthnParts, lowS, parsePublicKey } from "./userop";

/**
 * Passkeys, straight on the browser's Web Authentication API.
 * A passkey is made on the user's device, never leaves it, and signs only after face, fingerprint or device PIN.
 */

export class PasskeyError extends Error {
  constructor(
    message: string,
    public code: "unsupported" | "cancelled" | "failed",
  ) {
    super(message);
  }
}

export type Passkey = { credentialId: string; publicKey: PublicKey };

export type Assertion = WebAuthnParts & {
  credentialId: string;
  /** Raw signature as the device produced it (ASN.1 DER), for checking on the server. */
  signatureDer: Hex;
};

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials;
}

function wrap(e: unknown): PasskeyError {
  if (e instanceof PasskeyError) return e;
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "AbortError") {
    return new PasskeyError("You closed the prompt before finishing. Nothing was changed.", "cancelled");
  }
  return new PasskeyError((e as Error)?.message || "The passkey could not be used.", "failed");
}

/** Makes a new passkey on this device. `label` is what the device shows in its own passkey list. */
export async function createPasskey(label: string): Promise<Passkey> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.", "unsupported");
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: PRODUCT.name, id: window.location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: label, displayName: label },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }], // ES256: P-256, the curve QIE can check
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        attestation: "none",
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError("No passkey was made.", "failed");
    const response = cred.response as AuthenticatorAttestationResponse;
    const spki = response.getPublicKey();
    if (!spki) throw new PasskeyError("This device did not return a usable key.", "failed");
    const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
    return { credentialId: b64url(cred.rawId), publicKey: parsePublicKey(bytesToHex(raw)) };
  } catch (e) {
    throw wrap(e);
  }
}

/** Reads the two numbers out of an ASN.1 DER ECDSA signature. */
export function parseDerSignature(der: Uint8Array): { r: bigint; s: bigint } {
  let i = 0;
  const expect = (tag: number) => {
    if (der[i++] !== tag) throw new Error("Malformed signature");
  };
  const length = () => {
    let len = der[i++];
    if (len & 0x80) {
      const n = len & 0x7f;
      len = 0;
      for (let k = 0; k < n; k++) len = (len << 8) | der[i++];
    }
    return len;
  };
  const int = () => {
    expect(0x02);
    const len = length();
    const v = BigInt(bytesToHex(der.slice(i, i + len)));
    i += len;
    return v;
  };
  expect(0x30);
  length();
  return { r: int(), s: int() };
}

/**
 * Asks a passkey to sign `challenge` (32 bytes, hex). With no `credentialId` the device offers every passkey it
 * holds for this site, which is how signing in works without typing anything.
 */
export async function signWithPasskey(challenge: Hex, credentialId?: string): Promise<Assertion> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.", "unsupported");
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: hexToBytes(challenge) as BufferSource,
        rpId: window.location.hostname,
        userVerification: "required",
        allowCredentials: credentialId ? [{ type: "public-key", id: fromB64url(credentialId) as BufferSource }] : [],
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError("No passkey answered.", "failed");
    const response = cred.response as AuthenticatorAssertionResponse;
    const authenticatorData = new Uint8Array(response.authenticatorData);
    if ((authenticatorData[32] & 0x04) === 0) {
      throw new PasskeyError("Your device did not confirm it was you. Use face, fingerprint or your device PIN.", "failed");
    }
    const clientDataJSON = new TextDecoder().decode(response.clientDataJSON);
    const der = new Uint8Array(response.signature);
    const { r, s } = parseDerSignature(der);
    return {
      credentialId: b64url(cred.rawId),
      authenticatorData: bytesToHex(authenticatorData),
      clientDataJSON,
      challengeIndex: clientDataJSON.indexOf('"challenge"'),
      typeIndex: clientDataJSON.indexOf('"type"'),
      r,
      s: lowS(s),
      signatureDer: bytesToHex(der),
    };
  } catch (e) {
    throw wrap(e);
  }
}
