import { createPublicClient, defineChain, fallback, http } from "viem";
import { CHAIN, RPC_URLS } from "./config";

export const qie = defineChain({
  id: CHAIN.id,
  name: CHAIN.name,
  nativeCurrency: { name: CHAIN.symbol, symbol: CHAIN.symbol, decimals: CHAIN.decimals },
  rpcUrls: { default: { http: RPC_URLS } },
  blockExplorers: { default: { name: "QIE Explorer", url: CHAIN.explorer } },
});

/**
 * Reads the chain, moving to the next endpoint when one fails. Reads made at the same moment go to the node as one
 * batched request, and a node that turns a request away is asked again after a short wait: QIE's testnet nodes
 * accept about ten requests at once and refuse the rest, and a busy mainnet node could do the same.
 */
export const publicClient = createPublicClient({
  chain: qie,
  transport: fallback(RPC_URLS.map((u) => http(u, { timeout: 12_000, retryCount: 3, retryDelay: 400, batch: { batchSize: 25, wait: 16 } }))),
  pollingInterval: 1_000,
});
