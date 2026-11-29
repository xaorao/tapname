import "server-only";
import { createHmac } from "node:crypto";
import type { Address } from "viem";

/**
 * QIE Pass: "is a checked person behind this wallet or name?". One silent yes-or-no call to QIE's partner
 * service; no personal data is asked for, returned or stored, and the person is not notified.
 *
 * The request shape below was read in two other teams' public code, which agree with each other, and has not been
 * run by us against QIE's service: that needs partner keys. Until keys are set in the environment this module is
 * off and every answer is "off", which shows nothing on screen.
 */
export type PassAnswer = "verified" | "unverified" | "unknown" | "off";

const PATH = "/api/v1/partners/verification-requests/is-verified";
const YES_NO_LIFE = 3600_000;
const UNKNOWN_LIFE = 60_000;
const TIMEOUT = 2500;

type Config = { baseUrl: string; publicKey: string; secret: string };

export function passConfig(e: Record<string, string | undefined> = process.env): Config | null {
  const publicKey = e.QIE_PASS_PUBLIC_KEY;
  const secret = e.QIE_PASS_SECRET_KEY;
  if (!publicKey || !secret) return null;
  return { baseUrl: (e.QIE_PASS_BASE_URL || "https://pass-api.qie.digital").replace(/\/+$/, ""), publicKey, secret };
}

/** The three headers that prove a request is ours: the key, the time in milliseconds, and a keyed hash of both. */
export function passHeaders(c: Pick<Config, "publicKey" | "secret">, now = Date.now()): Record<string, string> {
  const timestamp = String(now);
  return {
    "X-Public-Key": c.publicKey,
    "X-Timestamp": timestamp,
    "X-Signature": createHmac("sha256", c.secret).update(c.publicKey + timestamp).digest("hex"),
    "Content-Type": "application/json",
  };
}

const cache = new Map<string, { answer: PassAnswer; until: number }>();
export const clearPassCache = () => cache.clear();

/** One identifier: a 0x address or `name.qie`. Only a literal `true` from QIE counts as verified. */
async function ask(c: Config, identifier: string, fetchImpl: typeof fetch): Promise<PassAnswer> {
  const key = `${c.baseUrl}|${identifier.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.answer;
  let answer: PassAnswer = "unknown";
  try {
    const res = await fetchImpl(`${c.baseUrl}${PATH}?identifier=${encodeURIComponent(identifier)}`, { headers: passHeaders(c), signal: AbortSignal.timeout(TIMEOUT) });
    if (res.ok) {
      const json = (await res.json()) as { success?: unknown; data?: { isVerified?: unknown } };
      if (json?.success === true && typeof json.data?.isVerified === "boolean") answer = json.data.isVerified ? "verified" : "unverified";
    }
    // Anything else (refused keys, an error, an answer in another shape) is "we could not check", never "not verified".
  } catch {
    answer = "unknown";
  }
  cache.set(key, { answer, until: Date.now() + (answer === "unknown" ? UNKNOWN_LIFE : YES_NO_LIFE) });
  return answer;
}

/**
 * Whether QIE says a checked person holds this account. The name is asked first, then the wallet. The identifiers
 * come only from the chain (the payee address, and a `.qie` name that address owns), never from anything a page's
 * owner typed, so a page cannot talk its way into the mark.
 */
export async function passStatus(wallet: Address, qieName: string | null, opts: { config?: Config | null; fetchImpl?: typeof fetch } = {}): Promise<PassAnswer> {
  const c = opts.config === undefined ? passConfig() : opts.config;
  if (!c) return "off";
  const ids = [...(qieName ? [`${qieName}.qie`] : []), wallet];
  let sawUnknown = false;
  for (const id of ids) {
    const a = await ask(c, id, opts.fetchImpl ?? fetch);
    if (a === "verified") return "verified";
    if (a === "unknown") sawUnknown = true;
  }
  return sawUnknown ? "unknown" : "unverified";
}
