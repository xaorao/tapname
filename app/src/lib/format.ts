import type { Address } from "viem";

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function timeAgo(unix: number, nowMs = Date.now()): string {
  const s = Math.max(0, Math.floor(nowMs / 1000) - unix);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** "1 payment", "2 payments". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type { Address };
