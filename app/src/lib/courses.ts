/**
 * When a lesson of a course can be read. Pure rules, so the page and the server always agree.
 */
export type LessonRule = { free: boolean; afterDays: number };
export type LessonState = { open: boolean; why: "preview" | "owner" | "bought" | "not-bought" | "not-yet"; opensAt?: number };

const DAY = 86_400;

/**
 * @param joinedAt When the reader bought the course, in seconds, or null if they have not.
 * @param now The current time in seconds.
 * A free lesson is open to everyone. Other lessons open `afterDays` whole days after buying; 0 means at once.
 */
export function lessonState(rule: LessonRule, joinedAt: number | null, now: number, owner = false): LessonState {
  if (owner) return { open: true, why: "owner" };
  if (rule.free) return { open: true, why: "preview" };
  if (joinedAt === null) return { open: false, why: "not-bought" };
  const opensAt = joinedAt + rule.afterDays * DAY;
  return now >= opensAt ? { open: true, why: "bought" } : { open: false, why: "not-yet", opensAt };
}

/** How long until a time, in words a person would use. */
export function waitText(opensAt: number, now: number): string {
  const s = Math.max(0, opensAt - now);
  if (s >= 2 * DAY) return `in ${Math.ceil(s / DAY)} days`;
  if (s > DAY) return "in 2 days";
  if (s > 3600) return `in ${Math.ceil(s / 3600)} hours`;
  return "within the hour";
}
