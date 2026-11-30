import "server-only";
import { type Address, type Hex, createWalletClient, fallback, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicClient, qie } from "@/lib/chain";
import { RPC_URLS } from "@/lib/config";
import { centsToWei, getPrice } from "@/lib/price";
import { db, now } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { ipKey } from "./ipkey";
import { enqueueTrace } from "./activity";

/** What a newcomer is given: enough for one $1 payment, plus a little for price movement. */
const TRIAL_CENTS = 110;
const DAY = 86_400;

export type TrialOffer = { available: boolean; cents: number; left: number; reason?: string };

const used = () => (db().prepare("SELECT COUNT(*) AS n FROM trial_grants").get() as { n: number }).n;

/**
 * Whether this account can be given trial money now. One grant per account and per connection a day, a fixed total,
 * and never to an account that already holds enough to pay $1. The reason says which rule stopped it.
 */
export async function trialOffer(wallet: Address, ip: string): Promise<TrialOffer> {
  const key = env.floatKey();
  const left = Math.max(0, env.floatMaxGrants() - used());
  const off = (reason: string): TrialOffer => ({ available: false, cents: TRIAL_CENTS, left, reason });
  if (!key) return off("not offered on this site");
  // Real visitors always come through the public address, which vouches for them; anything else gets nothing.
  if (ip === "unvouched") return off("open the site at its public address to get it");
  if (left === 0) return off("all the trial money has been given out");
  const d = db();
  if (d.prepare("SELECT 1 FROM trial_grants WHERE wallet = ?").get(wallet.toLowerCase())) return off("this account has had its trial money");
  const today = (d.prepare("SELECT COUNT(*) AS n FROM trial_grants WHERE ip = ? AND at > ?").get(ipKey(ip), now() - DAY) as { n: number }).n;
  if (today >= env.floatPerIpDay() && !env.floatExemptIps().includes(ip)) return off("trial money was given to this connection today");
  const price = await getPrice();
  const amount = centsToWei(TRIAL_CENTS, price);
  if ((await publicClient.getBalance({ address: wallet })) >= amount) return off("this account already holds enough to try a payment");
  // what the fund can really still cover, leaving a little for the network fee of each send
  const canCover = Number((await publicClient.getBalance({ address: privateKeyToAccount(key).address })) / (amount + amount / 50n));
  if (canCover < 1) return off("the trial money has run out for now");
  return { available: true, cents: TRIAL_CENTS, left: Math.min(left, canCover) };
}

let giving: Promise<unknown> = Promise.resolve();

/** Sends the trial money to the signed-in account. Grants are made one at a time so two requests cannot both pass. */
export function giveTrial(wallet: Address, ip: string): Promise<{ txHash: Hex; amount: string }> {
  const run = giving.then(async () => {
    const offer = await trialOffer(wallet, ip);
    if (!offer.available) throw new HttpError(`No trial money: ${offer.reason}.`, 409);
    const key = env.floatKey()!;
    const price = await getPrice();
    const amount = centsToWei(TRIAL_CENTS, price);
    const client = createWalletClient({ chain: qie, transport: fallback(RPC_URLS.map((u) => http(u, { retryCount: 2 }))), account: privateKeyToAccount(key) });
    // Recorded before sending, so a crash cannot lead to a second grant; removed again if the send fails.
    db().prepare("INSERT INTO trial_grants (wallet, ip, amount, tx_hash, at) VALUES (?, ?, ?, '', ?)").run(wallet.toLowerCase(), ipKey(ip), amount.toString(), now());
    try {
      const txHash = await client.sendTransaction({ to: wallet, value: amount, type: "legacy" });
      const r = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 90_000 });
      if (r.status !== "success") throw new Error("reverted");
      db().prepare("UPDATE trial_grants SET tx_hash = ? WHERE wallet = ?").run(txHash, wallet.toLowerCase());
      enqueueTrace(txHash);
      return { txHash, amount: amount.toString() };
    } catch {
      db().prepare("DELETE FROM trial_grants WHERE wallet = ? AND tx_hash = ''").run(wallet.toLowerCase());
      throw new HttpError("The trial money could not be sent just now. Try again in a minute.", 503);
    }
  });
  giving = run.catch(() => undefined);
  return run;
}
