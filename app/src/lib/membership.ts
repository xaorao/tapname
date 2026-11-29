/**
 * How long a membership runs, worked out only from the payments made for it. Nothing is ever pulled from anyone:
 * a member pays for a month (or several at once) and the membership simply lasts that long.
 */
export const MONTH = 30 * 24 * 3600;
/** A payment is quoted at one moment and valued at another; this much drift is forgiven. */
export const PRICE_TOLERANCE = 0.95;

export type Payment = { time: number; cents: number };

/**
 * When a membership ends, given every payment made for one seat at `price` cents a month.
 * A payment buys as many whole months as it covers. Months bought while a membership is still running are added
 * to its end; months bought after it lapsed start from the day of that payment. Returns 0 if never a member.
 */
export function paidUntil(payments: Payment[], price: number): number {
  let until = 0;
  for (const p of [...payments].sort((a, b) => a.time - b.time)) {
    const months = Math.floor(p.cents / (price * PRICE_TOLERANCE));
    if (months < 1) continue;
    until = Math.max(until, p.time) + months * MONTH;
  }
  return until;
}

export const daysLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 86400));
