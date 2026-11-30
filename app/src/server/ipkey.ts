import { createHmac } from "node:crypto";
import { env } from "./env";

/**
 * What is stored in place of a visitor's connection address. The limits that use it (trial money and network fees
 * per connection) only need to tell one connection from another, so the address itself is never written down: only a
 * keyed fingerprint that cannot be turned back into it without this server's secret.
 */
export function ipKey(ip: string): string {
  if (ip === "unvouched" || ip.startsWith("h:")) return ip;
  return `h:${createHmac("sha256", env.sessionSecret()).update(`ip:${ip}`).digest("hex").slice(0, 32)}`;
}
