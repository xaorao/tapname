import "server-only";
import type { Hex } from "viem";

const dev = process.env.NODE_ENV !== "production";

// The well-known Anvil test keys. Used only on the local copy of mainnet; they hold nothing real.
const ANVIL_RELAYER = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const ANVIL_SPONSOR = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

function secret(name: string, devFallback: string): string {
  const v = process.env[name];
  if (v && v.length > 0) return v;
  if (dev) return devFallback;
  throw new Error(`${name} is not set. It must be supplied through the environment in production.`);
}

export const env = {
  dev,
  /** Pays gas to submit operations. Holds only a small float. */
  relayerKey: () => secret("RELAYER_KEY", ANVIL_RELAYER) as Hex,
  /** Signs gas-sponsorship approvals. Must match the paymaster's `verifyingSigner`. */
  sponsorKey: () => secret("SPONSOR_KEY", ANVIL_SPONSOR) as Hex,
  /**
   * Optional. A small, separate wallet that gives a newcomer just enough to try one $1 payment. Unset, the offer
   * is not shown. It holds only what we choose to put in it and has no power over anything else.
   */
  floatKey: () => (process.env.FLOAT_KEY && process.env.FLOAT_KEY.length > 0 ? (process.env.FLOAT_KEY as Hex) : null),
  /** At most this many newcomers are given the trial money, in all. */
  floatMaxGrants: () => Number(process.env.FLOAT_MAX_GRANTS || 25),
  /** Grants per connection a day. One on a real site; raised for automated test runs, which come from one place. */
  floatPerIpDay: () => Number(process.env.FLOAT_PER_IP_DAY || 1),
  /** Connections the daily limit does not apply to: only the operator's own test machine, set only during a test run. */
  floatExemptIps: () => (process.env.FLOAT_EXEMPT_IPS || "").split(",").map((s) => s.trim()).filter(Boolean),
  sessionSecret: () => secret("SESSION_SECRET", "dev-only-session-secret-not-for-production"),
  dataDir: process.env.DATA_DIR || "./data",
  /** The site passkeys are bound to. */
  rpId: process.env.RP_ID || "localhost",
  origins: (process.env.ORIGINS || "http://localhost:3210").split(","),
  /** Lets webhooks reach this machine. For local testing only; never set where real users are served. */
  allowLocalWebhooks: dev || process.env.ALLOW_LOCAL_WEBHOOKS === "1",
};
