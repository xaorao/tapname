/**
 * The arithmetic of sharing costs in a group. Everything is in whole US cents, so nothing is ever lost or made
 * by rounding: the parts of a split always add up to the whole, and balances always add up to zero.
 */

/** Splits `cents` among `n` people as evenly as whole cents allow. The first people carry the odd cents. */
export function splitEqually(cents: number, n: number): number[] {
  if (!Number.isInteger(cents) || cents < 0 || !Number.isInteger(n) || n < 1) throw new Error("bad split");
  const base = Math.floor(cents / n);
  const extra = cents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Splits `cents` in proportion to whole-number shares, such as 2 : 1. Whole cents only: after each person gets
 * their rounded-down part, the cents left over go one each to the largest remainders, so the parts add up exactly.
 */
export function splitByShares(cents: number, shares: number[]): number[] {
  const total = shares.reduce((a, b) => a + b, 0);
  if (!Number.isInteger(cents) || cents < 0 || shares.length === 0 || shares.some((s) => !Number.isInteger(s) || s < 0) || total === 0) throw new Error("bad split");
  const parts = shares.map((s) => Math.floor((cents * s) / total));
  const left = cents - parts.reduce((a, b) => a + b, 0);
  const byRemainder = shares.map((s, i) => ({ i, r: (cents * s) % total })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; k < left; k++) parts[byRemainder[k].i] += 1;
  return parts;
}

export type Expense = { payer: string; cents: number; shares: Record<string, number> };
export type Settled = { from: string; to: string; cents: number };
export type Transfer = { from: string; to: string; cents: number };

/**
 * What each member is owed (positive) or owes (negative). Paying for something raises your balance by what you
 * paid and lowers everyone's by their share; settling a debt raises the payer's balance and lowers the receiver's.
 */
export function balances(members: string[], expenses: Expense[], settled: Settled[]): Record<string, number> {
  const net: Record<string, number> = Object.fromEntries(members.map((m) => [m, 0]));
  const add = (who: string, cents: number) => {
    net[who] = (net[who] ?? 0) + cents;
  };
  for (const e of expenses) {
    add(e.payer, e.cents);
    for (const [who, share] of Object.entries(e.shares)) add(who, -share);
  }
  for (const s of settled) {
    add(s.from, s.cents);
    add(s.to, -s.cents);
  }
  return net;
}

/**
 * The fewest simple payments that clear every balance: at each step the person who owes most pays the person
 * owed most. With n people this never takes more than n - 1 payments.
 */
export function simplify(net: Record<string, number>): Transfer[] {
  const owes = Object.entries(net).filter(([, c]) => c < 0).map(([who, c]) => ({ who, cents: -c }));
  const owed = Object.entries(net).filter(([, c]) => c > 0).map(([who, c]) => ({ who, cents: c }));
  const byMost = (a: { who: string; cents: number }, b: { who: string; cents: number }) => b.cents - a.cents || (a.who < b.who ? -1 : 1);
  const out: Transfer[] = [];
  for (;;) {
    owes.sort(byMost);
    owed.sort(byMost);
    const d = owes[0];
    const c = owed[0];
    if (!d || !c || d.cents === 0 || c.cents === 0) break;
    const cents = Math.min(d.cents, c.cents);
    out.push({ from: d.who, to: c.who, cents });
    d.cents -= cents;
    c.cents -= cents;
    if (d.cents === 0) owes.shift();
    if (c.cents === 0) owed.shift();
  }
  return out;
}
