import local from "./deployment.json";
import mainnet from "./deployment-mainnet.json";
import testnet from "./deployment-testnet.json";

/**
 * Which QIE network this build talks to. "testnet" is QIE testnet (chain 1983), where the name registry, QUSDC,
 * the exchange and the price feed are stand-ins; anything else is the mainnet deployment (or its local copy).
 */
export const NETWORK = process.env.NEXT_PUBLIC_NETWORK === "testnet" ? "testnet" : "mainnet";
/**
 * True when this build talks to the product's real contracts on QIE mainnet. Without it, a mainnet build talks to
 * the copy of them on a local copy of the chain, which is where development and the tests run.
 */
export const LIVE = NETWORK === "mainnet" && process.env.NEXT_PUBLIC_DEPLOYMENT === "mainnet";
const deployment = NETWORK === "testnet" ? testnet : LIVE ? mainnet : local;

/** The product's working name. Kept in one place so it can be replaced without touching screens. */
export const PRODUCT = {
  name: "Tapname",
  wordmark: "tapname",
  tagline: "Pay anyone by name, with your face.",
} as const;

export const CHAIN = {
  id: deployment.chainId,
  name: "QIE",
  symbol: "QIE",
  decimals: 18,
  explorer: NETWORK === "testnet" ? "https://testnet.qie.digital" : "https://mainnet.qie.digital",
  /** Seconds between blocks, measured on mainnet. */
  blockTime: 3.65,
} as const;

const env = (v: string | undefined, fallback: string) => (v && v.length > 0 ? v : fallback);

/** RPC endpoints, tried in order. Development points at the local copy of mainnet. */
export const RPC_URLS: string[] = env(
  process.env.NEXT_PUBLIC_RPC_URLS,
  NETWORK === "testnet"
    ? "https://rpc4testnet.qie.digital,https://rpc5testnet.qie.digital"
    : LIVE || process.env.NODE_ENV === "production"
      ? [1, 2, 3, 4, 5].map((n) => `https://rpc${n}mainnet.qie.digital`).join(",")
      : "http://127.0.0.1:8545",
).split(",");

type Address = `0x${string}`;
export const ADDR = {
  entryPoint: deployment.entryPoint as Address,
  walletImplementation: deployment.walletImplementation as Address,
  factory: deployment.factory as Address,
  paymaster: deployment.paymaster as Address,
  receipts: deployment.receipts as Address,
  checkout: deployment.checkout as Address,
  escrow: deployment.escrow as Address,
  campaigns: deployment.campaigns as Address,
  streams: deployment.streams as Address,
  zone: deployment.zone as Address,
  router: deployment.router as Address,
  feed: deployment.feed as Address,
  qusdc: deployment.qusdc as Address,
} as const;

export const DEPLOY_BLOCK = BigInt(deployment.block);

/** Settings fixed in the checkout contract, repeated here for display. Tests assert they match the chain. */
export const CHECKOUT = {
  feeBps: 100,
  maxSwapQusdc: 20_000_000n,
} as const;

export const QUSDC_DECIMALS = 6;

/**
 * A genuine account is a minimal proxy with exactly this code, pointing at the product's wallet implementation.
 * Read from a wallet created by the factory on a fork of mainnet; a test asserts it still matches.
 */
export const WALLET_PROXY_CODE =
  "0x363d3d373d3d363d7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc545af43d6000803e6038573d6000fd5b3d6000f3";
export const IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
