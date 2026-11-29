import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { Address } from "viem";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";

const COOKIE = "tn_session";
const TTL = 30 * 24 * 3600;

export type Session = { wallet: Address; credentialId: string; exp: number };

const sign = (payload: string) => createHmac("sha256", env.sessionSecret()).update(payload).digest("base64url");

export async function startSession(wallet: Address, credentialId: string) {
  const s: Session = { wallet, credentialId, exp: now() + TTL };
  const payload = Buffer.from(JSON.stringify(s)).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: !env.dev,
    path: "/",
    maxAge: TTL,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in account, or null. The cookie cannot be forged without the server's secret. */
export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, mac] = raw.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    return s.exp > now() ? s : null;
  } catch {
    return null;
  }
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError("Please sign in first.", 401);
  return s;
}

/** A one-time random challenge for signing in, kept for two minutes. */
export function newChallenge(): string {
  const c = randomBytes(32).toString("hex");
  const d = db();
  d.prepare("DELETE FROM challenges WHERE expires_at < ?").run(now());
  d.prepare("INSERT INTO challenges (challenge, expires_at) VALUES (?, ?)").run(c, now() + 120);
  return c;
}

/** True once, for a challenge that was issued and has not expired. */
export function consumeChallenge(c: string): boolean {
  const r = db().prepare("DELETE FROM challenges WHERE challenge = ? AND expires_at >= ?").run(c, now());
  return r.changes === 1;
}
