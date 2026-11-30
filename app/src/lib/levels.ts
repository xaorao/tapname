/**
 * Levels and streaks of a supporter, worked out only from the payments they made to one person.
 * Nothing here is stored: the same payments always give the same level and the same streak.
 */
export type Level = { level: number; name: string; from: number };

/** What each level is called and how much support, in US cents, reaches it. */
export const LEVELS: Level[] = [
  { level: 1, name: "Friend", from: 100 },
  { level: 2, name: "Good friend", from: 1_000 },
  { level: 3, name: "Best friend", from: 5_000 },
  { level: 4, name: "Champion", from: 20_000 },
  { level: 5, name: "Legend", from: 100_000 },
];

/** `progress` is the share of the next level's amount already given, from 0 to 1. */
export type Standing = { level: number; name: string; cents: number; next: Level | null; toNext: number; progress: number };

/**
 * A payment is quoted in dollars at one moment and valued at another, so someone who paid "$10" may be recorded
 * a few cents short. A level is reached at 98% of its amount so that never costs them the level.
 */
export const LEVEL_TOLERANCE = 0.98;
const reached = (cents: number, l: Level) => cents >= Math.ceil(l.from * LEVEL_TOLERANCE);

export function standing(cents: number): Standing {
  let at: Level | null = null;
  for (const l of LEVELS) if (reached(cents, l)) at = l;
  const next = LEVELS.find((l) => !reached(cents, l)) ?? null;
  return {
    level: at?.level ?? 0,
    // someone who has given something, but not yet a level's worth, is still a supporter
    name: at?.name ?? (cents > 0 ? "New supporter" : "Not a supporter yet"),
    cents,
    next,
    toNext: next ? Math.max(1, next.from - cents) : 0,
    progress: next ? Math.min(1, Math.max(0, cents / next.from)) : 1,
  };
}

/** Months since year 0 for a time in seconds, in UTC. Two times in the same calendar month give the same number. */
export const monthOf = (unix: number) => {
  const d = new Date(unix * 1000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

export type Streak = { months: number; alive: boolean; frozen: boolean };

/**
 * How many calendar months in a row someone has supported, counted back from `now`.
 * The streak is alive if they supported this month or last month (this month is not over yet).
 * One missed month inside the run is forgiven and marked as frozen; a second miss ends it.
 */
export function streak(times: number[], now: number): Streak {
  const months = new Set(times.map(monthOf));
  const current = monthOf(now);
  let m = months.has(current) ? current : months.has(current - 1) ? current - 1 : null;
  if (m === null) return { months: 0, alive: false, frozen: false };
  let count = 0;
  let frozen = false;
  for (;;) {
    if (months.has(m)) {
      count++;
      m--;
    } else if (!frozen && months.has(m - 1)) {
      frozen = true; // one gap is skipped, not counted
      m--;
    } else break;
  }
  return { months: count, alive: true, frozen };
}
