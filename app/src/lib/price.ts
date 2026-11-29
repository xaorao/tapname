import { parseAbi } from "viem";
import { feedAbi } from "./abi";
import { publicClient } from "./chain";
import { ADDR } from "./config";

const routerAbi = parseAbi([
  "function WETH() view returns (address)",
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
]);

export type Price = {
  /** US dollars for one QIE, scaled by 1e8. */
  usdE8: bigint;
  /** Where the figure came from. */
  source: "feed" | "pool";
  /** Seconds since the price feed last updated. */
  feedAge: number;
};

/** The feed is used while it is fresh; after that the exchange pool's own price is closer to the truth. */
const FEED_FRESH = 2 * 3600;

let wqie: `0x${string}` | undefined;

/**
 * Dollar price of QIE. Shown as an estimate everywhere: what a payer signs is always an exact amount of QIE.
 */
export async function getPrice(): Promise<Price> {
  const [round, block] = await Promise.all([
    publicClient.readContract({ address: ADDR.feed, abi: feedAbi, functionName: "latestRoundData" }),
    publicClient.getBlock(),
  ]);
  const feedAge = Math.max(0, Number(block.timestamp - round[3]));
  if (round[1] > 0n && feedAge <= FEED_FRESH) return { usdE8: round[1], source: "feed", feedAge };
  try {
    wqie ??= await publicClient.readContract({ address: ADDR.router, abi: routerAbi, functionName: "WETH" });
    const out = await publicClient.readContract({
      address: ADDR.router,
      abi: routerAbi,
      functionName: "getAmountsOut",
      args: [10n ** 18n, [wqie, ADDR.qusdc]],
    });
    // 1 QIE -> QUSDC (6 decimals), with the pool's 0.3% fee added back to get the mid price
    const usdE8 = (out[1] * 100n * 1000n) / 997n;
    if (usdE8 > 0n) return { usdE8, source: "pool", feedAge };
  } catch {
    // fall through to the feed
  }
  if (round[1] <= 0n) throw new Error("No price is available right now.");
  return { usdE8: round[1], source: "feed", feedAge };
}

/**
 * The step a QIE amount is rounded to: 0.01 QIE, or a smaller power of ten if 0.01 QIE is worth more than a fifth
 * of a cent. At today's price 0.01 QIE is worth about 0.16 cents, so amounts read as "18.94 QIE"; if QIE were worth
 * a hundred times more, rounding to 0.01 would move a $3 payment by a dollar, so the step shrinks with the price.
 */
export function roundingStep(p: Price): bigint {
  let step = 10n ** 16n;
  // the value of `step` in cents is step * usdE8 / 1e24; keep it at or under 0.2 cents
  while (step > 1n && step * p.usdE8 * 5n > 10n ** 24n) step /= 10n;
  return step;
}

/** QIE (wei) worth `cents` US cents, rounded so the amount reads cleanly without moving its value by more than 0.1 cent. */
export function centsToWei(cents: number, p: Price): bigint {
  const wei = (BigInt(cents) * 10n ** 24n) / p.usdE8; // cents * 1e-2 USD / (usdE8 * 1e-8) * 1e18
  const step = roundingStep(p);
  return ((wei + step / 2n) / step) * step || step;
}

export function weiToCents(wei: bigint, p: Price): number {
  return Number((wei * p.usdE8 + 5n * 10n ** 23n) / 10n ** 24n); // to the nearest cent
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * A QIE amount as text. With no `digits`, two decimals, or more for amounts under a hundredth of a QIE so that at
 * least three figures show: "18.94", "0.00301".
 */
export function formatQie(wei: bigint, digits?: number): string {
  const auto = digits === undefined;
  if (digits === undefined) {
    digits = 2;
    // Under one QIE, show three figures that mean something, so a fee of 0.0593 is not written as 0.05
    // beside amounts it no longer adds up with.
    while (digits < 8 && wei > 0n && wei < 10n ** 18n && wei * 10n ** BigInt(digits) < 100n * 10n ** 18n) digits++;
  }
  const whole = wei / 10n ** 18n;
  const frac = ((wei % 10n ** 18n) * 10n ** BigInt(digits)) / 10n ** 18n;
  const w = whole.toLocaleString("en-US");
  if (digits === 0) return w;
  let f = frac.toString().padStart(digits, "0");
  // zeros past the second decimal say nothing
  while (auto && f.length > 2 && f.endsWith("0")) f = f.slice(0, -1);
  return `${w}.${f}`;
}
