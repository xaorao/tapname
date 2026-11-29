import "server-only";
import { type Address, isAddressEqual } from "viem";
import { receiptsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR } from "@/lib/config";
import { normaliseHandle } from "@/lib/handle";
import { syncReceipts, totalsOf } from "./indexer";
import { rememberName } from "./labels";
import { qieNameOwner } from "./names";
import { passStatus } from "./qiepass";
import { type Page, pageByHandle, pageByWallet } from "./pages";

export type Profile = {
  /** What appears in the address bar: `anish.qie` or a handle. */
  slug: string;
  /** The `.qie` label when the account really owns that name on the chain; otherwise null. */
  qieName: string | null;
  payee: Address;
  page: Page | null;
  /** Payments this account has received through the checkout, read from the chain. */
  received: number;
  supporters: number;
  /** True only when QIE Pass answered, just now or within the hour, that a checked person holds this account. */
  verifiedPerson: boolean;
};

export type Lookup = { profile: Profile } | { redirect: string } | { notFound: true };

/**
 * Finds who a URL segment refers to. `name.qie` is looked up on the chain, so any existing `.qie` name can be paid
 * whether or not its owner has joined. A bare handle is one of our own pages.
 */
export async function lookup(segment: string): Promise<Lookup> {
  const raw = decodeURIComponent(segment).trim().toLowerCase();
  let payee: Address;
  let page: Page | null;
  let qieName: string | null = null;
  let slug: string;

  if (raw.endsWith(".qie")) {
    const label = raw.slice(0, -4);
    const owner = await qieNameOwner(label);
    if (!owner) return { notFound: true };
    payee = owner;
    rememberName(owner, label);
    page = pageByWallet(owner);
    qieName = label;
    slug = `${label}.qie`;
  } else {
    const handle = normaliseHandle(raw);
    page = pageByHandle(handle);
    if (!page) {
      return (await qieNameOwner(handle)) ? { redirect: `/${handle}.qie` } : { notFound: true };
    }
    payee = page.wallet;
    const owner = await qieNameOwner(handle);
    if (owner && isAddressEqual(owner, payee)) qieName = handle;
    slug = handle;
  }

  await syncReceipts().catch(() => undefined);
  const received = await publicClient
    .readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "receivedCount", args: [ADDR.checkout, payee] })
    .catch(() => 0n);
  const verifiedPerson = (await passStatus(payee, qieName)) === "verified";
  return { profile: { slug, qieName, payee, page, received: Number(received), supporters: totalsOf(payee).supporters, verifiedPerson } };
}
