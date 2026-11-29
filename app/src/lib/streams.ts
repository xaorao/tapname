/**
 * What a stream has earned at a moment, by the same rule as the contract: nothing before the start, everything
 * from the end, and an even share of the time in between. Used to draw the amount growing between reads of the chain.
 */
export function earnedAt(total: bigint, startAt: number, endAt: number, now: number): bigint {
  if (now <= startAt) return 0n;
  if (now >= endAt) return total;
  return (total * BigInt(Math.floor(now - startAt))) / BigInt(endAt - startAt);
}

export const UNITS = { minutes: 60, hours: 3600, days: 86_400 } as const;
export type Unit = keyof typeof UNITS;
/** The contract's longest stream. */
export const MAX_SECONDS = 366 * 86_400;

/** A length in words, such as "30 days" or "1 minute". */
export function lengthText(seconds: number): string {
  const unit = seconds % 86_400 === 0 ? "day" : seconds % 3600 === 0 ? "hour" : "minute";
  const n = Math.round(seconds / (unit === "day" ? 86_400 : unit === "hour" ? 3600 : 60));
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
