import "server-only";
import { formatEther } from "viem";
import { receiptsAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN, LIVE, NETWORK } from "@/lib/config";
import { receiptRow, syncReceipts } from "./indexer";
import { labelFor } from "./labels";

export type LiveFacts = {
  /** Where these numbers come from, in words a visitor understands. */
  where: string;
  real: boolean;
  receipts: number;
  heldInCheckout: string;
  latest: { id: number; to: string; cents: number; explorer: string } | null;
};

/**
 * A few numbers read from the chain for the front page. Every one can be checked by a visitor: the receipt count
 * and the checkout's balance on the explorer, the latest receipt on its own page. Null if the chain cannot be read,
 * in which case the page shows nothing rather than a guess.
 */
export async function liveFacts(): Promise<LiveFacts | null> {
  try {
    const [count, held] = await Promise.all([
      publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "count" }),
      publicClient.getBalance({ address: ADDR.checkout }),
    ]);
    await syncReceipts().catch(() => undefined);
    const last = count > 0n ? receiptRow(Number(count)) : null;
    return {
      where: LIVE ? "QIE mainnet" : NETWORK === "testnet" ? "QIE testnet" : "a test copy of QIE mainnet",
      real: LIVE,
      receipts: Number(count),
      heldInCheckout: formatEther(held),
      latest: last ? { id: last.id, to: labelFor(last.payee), cents: last.usd_cents, explorer: `${CHAIN.explorer}/tx/${last.tx_hash}` } : null,
    };
  } catch {
    return null;
  }
}
