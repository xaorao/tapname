import "server-only";
import type { Address } from "viem";
import { shortAddress } from "@/lib/format";
import { db, now } from "./db";

const NAME_TTL = 24 * 3600;

/** Remembers that `label.qie` resolved to this account on the chain just now. */
export function rememberName(wallet: Address, label: string) {
  db()
    .prepare("INSERT INTO name_cache (wallet, label, at) VALUES (?, ?, ?) ON CONFLICT(wallet) DO UPDATE SET label = excluded.label, at = excluded.at")
    .run(wallet.toLowerCase(), label, now());
}

/** The address-bar name of an account: its page handle, or a `.qie` name seen resolving to it in the last day. */
export function slugOf(wallet: Address | string): string | null {
  const w = wallet.toLowerCase();
  const page = db().prepare("SELECT handle FROM pages WHERE wallet = ?").get(w) as { handle: string } | undefined;
  if (page) return page.handle;
  const name = db().prepare("SELECT label FROM name_cache WHERE wallet = ? AND at > ?").get(w, now() - NAME_TTL) as { label: string } | undefined;
  return name ? `${name.label}.qie` : null;
}

/** How to show an account to other people: its name if it has one, otherwise a shortened address. */
export function labelFor(wallet: string): string {
  return slugOf(wallet) ?? shortAddress(wallet);
}

/** How to name an account in a sentence: the name its owner chose for their page, otherwise its address-bar name. */
export function nameFor(wallet: string): string {
  const page = db().prepare("SELECT display_name FROM pages WHERE wallet = ?").get(wallet.toLowerCase()) as { display_name: string } | undefined;
  return page?.display_name?.trim() || labelFor(wallet);
}
