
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

export type Passkey = { credentialId: string; publicKey: PublicKey; userId: string };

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

/**
 * The one site name every passkey is made for. Fixed at build time on the public site, so a passkey made there
 * always works there, whatever address the page was reached by. Elsewhere (development, testnet) it is this host.
 */
export function rpId(): string {
  return process.env.NEXT_PUBLIC_RP_ID || window.location.hostname;
}

/** Null when passkeys can work on this page, or a sentence saying where to open it instead. */
export function wrongHost(): string | null {
  const id = rpId();
  const host = window.location.hostname;
  return host === id || host.endsWith(`.${id}`) ? null : `Passkeys for this site work only at ${id}. Open the page there.`;
}

/**
 * Apps such as Instagram, Facebook, TikTok, LINE and Snapchat open links in their own browser, where passkeys
 * usually cannot be made or used (Apple and Android leave it to each app). True when this looks like one.
 */
export function inAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Line\/|TikTok|musical_ly|Bytedance|Snapchat|Twitter|Pinterest|LinkedInApp|; wv\)/i.test(navigator.userAgent);
}

function wrap(e: unknown, making: boolean): PasskeyError {
  if (e instanceof PasskeyError) return e;
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "AbortError") {
    return new PasskeyError(
      making
        ? "No passkey was made. If you closed the prompt, nothing changed. If it closed by itself, wait a minute and try again, or open this page in Safari or Chrome."
        : "No passkey was used, so nothing happened. If your device offered no passkey, this account's passkey is on another device: use that one, or a phone near you.",
      "cancelled",
    );
  }
  if (name === "NotSupportedError") {
    return new PasskeyError("This device cannot make the kind of passkey QIE can check. In the prompt, choose to use a phone or tablet instead, or continue with QIE Wallet.", "unsupported");
  }
  if (name === "InvalidStateError") {
    return new PasskeyError("This device already holds a passkey for this account. Add the spare on another device or a security key.", "failed");
  }
  if (name === "SecurityError") {
    return new PasskeyError(wrongHost() ?? "This page is not allowed to use passkeys. Open it in Safari or Chrome.", "unsupported");
  }
  return new PasskeyError((e as Error)?.message || "The passkey could not be used.", "failed");
}

/** Makes a new passkey on this device. `label` is what the device shows in its own passkey list. */
export async function createPasskey(label: string, exclude: string[] = []): Promise<Passkey> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.", "unsupported");
  const away = wrongHost();
  if (away) throw new PasskeyError(away, "unsupported");
  // A fresh random id per passkey: reusing one would make the device replace an existing passkey, which is the
  // owner of a real account on the chain.
  const userId = crypto.getRandomValues(new Uint8Array(16));
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: PRODUCT.name, id: rpId() },
        user: { id: userId, name: label, displayName: label },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }], // ES256: P-256, the curve QIE can check
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        attestation: "none",
        // A spare must not land in the keychain that already holds this account's passkey, or it adds no backup.
        excludeCredentials: exclude.map((id) => ({ type: "public-key" as const, id: fromB64url(id) as BufferSource })),
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) throw new PasskeyError("No passkey was made.", "failed");
    const response = cred.response as AuthenticatorAttestationResponse;
    const spki = response.getPublicKey();
    if (!spki) throw new PasskeyError("This device did not return a usable key.", "failed");
    const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
    rememberUserId(b64url(cred.rawId), b64url(userId));
    return { credentialId: b64url(cred.rawId), publicKey: parsePublicKey(bytesToHex(raw)), userId: b64url(userId) };
  } catch (e) {
    throw wrap(e, true);
  }
}

const USER_IDS = "tn_passkey_users";
function rememberUserId(credentialId: string, userId: string) {
  try {
    const all = JSON.parse(localStorage.getItem(USER_IDS) || "{}") as Record<string, string>;
    all[credentialId] = userId;
    localStorage.setItem(USER_IDS, JSON.stringify(all));
  } catch {
    /* private window: the passkey keeps its first name */
  }
}

/**
 * Renames this device's passkey for an account in the device's own passkey list, so several passkeys are told
 * apart by the page they open. Only where the browser offers it (WebAuthn `signalCurrentUserDetails`); elsewhere
 * nothing happens.
 */
export async function renamePasskey(credentialId: string, name: string): Promise<void> {
  try {
    const userId = (JSON.parse(localStorage.getItem(USER_IDS) || "{}") as Record<string, string>)[credentialId];
    const signal = (window.PublicKeyCredential as unknown as { signalCurrentUserDetails?: (o: { rpId: string; userId: string; name: string; displayName: string }) => Promise<void> }).signalCurrentUserDetails;
    if (userId && signal) await signal.call(window.PublicKeyCredential, { rpId: rpId(), userId, name, displayName: name });
  } catch {
    /* a name is a convenience; never let it break anything */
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
  const away = wrongHost();
  if (away) throw new PasskeyError(away, "unsupported");
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: hexToBytes(challenge) as BufferSource,
        rpId: rpId(),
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
    throw wrap(e, false);
  }
}
