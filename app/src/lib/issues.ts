import type { z } from "zod";

/** Fields that hold US cents, so their limits read as dollars. */
const MONEY = new Set(["price", "amounts", "target", "goal", "per", "amount", "packPrice"]);

const FIELD: Record<string, string> = {
  title: "the title",
  name: "the name",
  body: "the description",
  url: "the web address",
  price: "the price",
  amounts: "each amount",
  target: "the goal",
  goal: "the goal",
  per: "the amount for a stamp",
  need: "the number of stamps",
  reward: "what a full card gets",
  perks: "the perks",
  limit: "the limit",
  capacity: "the number of guests",
  minutes: "the length of a session",
  cancelHours: "the free-cancel time",
  packSessions: "the number of sessions in a package",
  packPrice: "the package price",
  days: "the number of days",
  trialDays: "the free trial",
  afterDays: "the days until it opens",
  preview: "the preview",
  place: "the place",
  city: "the city",
  unit: "the word for one",
  detail: "the small print",
  displayName: "your name",
  bio: "the line about you",
  autoThanks: "the thank-you words",
  tiers: "the seats",
  stages: "the steps",
  lessons: "the lessons",
  slots: "the times",
  startsAt: "the start time",
  endsAt: "the end time",
};

const dollars = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A validation problem in plain words, naming the block it is in. The rules' own messages are kept when they were
 * written for people; the library's defaults ("Too small: expected string to have >=1 characters") never are.
 */
export function plainIssue(issue: z.core.$ZodIssue, blocks: { title?: string; type?: string }[] = []): string {
  const path = issue.path.map(String);
  const field = [...path].reverse().find((k) => Number.isNaN(Number(k))) ?? "";
  const name = FIELD[field] ?? "this field";
  const money = MONEY.has(field);
  const written = issue.message && !/^(Too small|Too big|Invalid|Expected|Required)\b/i.test(issue.message);
  let text: string;
  if (written) text = issue.message;
  else if (issue.code === "too_small") {
    const min = Number((issue as { minimum?: number | bigint }).minimum ?? 0);
    const origin = (issue as { origin?: string }).origin;
    if (origin === "string") text = min <= 1 ? `${cap(name)} is needed.` : `${cap(name)} needs at least ${min} characters.`;
    else if (origin === "array") text = `Add at least ${min} to ${name}.`;
    else text = `${cap(name)} must be at least ${money ? dollars(min) : min}.`;
  } else if (issue.code === "too_big") {
    const max = Number((issue as { maximum?: number | bigint }).maximum ?? 0);
    const origin = (issue as { origin?: string }).origin;
    if (origin === "string") text = `${cap(name)} can be up to ${max} characters.`;
    else if (origin === "array") text = `${cap(name)} can have up to ${max}.`;
    else text = `${cap(name)} can be up to ${money ? dollars(max) : max}.`;
  } else text = `${cap(name)} needs fixing.`;
  if (path[0] === "blocks" && path[1] !== undefined) {
    const b = blocks[Number(path[1])];
    const label = b?.title?.trim() || b?.type || "a block";
    return `“${label}”: ${text}`;
  }
  return text;
}
