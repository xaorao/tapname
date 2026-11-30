import "server-only";
import { NextResponse } from "next/server";
import { RelayError } from "./relayer";

/** Sent by the public front door with the visitor's address, which the front door reads from its own platform. */
export const FRONT_DOOR_IP = "x-tapname-client-ip";
/** Sent with it: a secret shared only by the front door and this server. */
export const FRONT_DOOR_KEY = "x-tapname-front-door";

function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/**
 * The visitor's address, for limits such as one trial grant per connection a day. Headers like X-Forwarded-For are
 * written by whoever sends the request, so behind a front door they are believed only when the front door vouches for
 * them with the shared secret. A request that reaches us any other way is counted as one shared visitor, so it can
 * never earn more than one allowance however it labels itself.
 */
export function clientIp(req: Request, secret = process.env.FRONT_DOOR_SECRET): string {
  if (secret) {
    const key = req.headers.get(FRONT_DOOR_KEY) ?? "";
    const ip = (req.headers.get(FRONT_DOOR_IP) ?? "").trim();
    return key && ip && same(key, secret) ? ip : "unvouched";
  }
  // no front door: this machine itself, or a test run
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : req.headers.get("x-real-ip")) || "local";
}

export class HttpError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Runs a route handler and turns thrown errors into a JSON answer with the right status. */
export async function handle<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn());
  } catch (e) {
    if (e instanceof RelayError || e instanceof HttpError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error(e);
    return NextResponse.json({ error: "Something went wrong on our side." }, { status: 500 });
  }
}
