"use client";

import type { Address, Hex } from "viem";
import { CHAIN, NETWORK, RPC_URLS } from "./config";

/** The part of a browser wallet a page talks to (EIP-1193). */
export type Provider = {
  request: (a: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
  on?: (event: string, fn: (...a: unknown[]) => void) => void;
  removeListener?: (event: string, fn: (...a: unknown[]) => void) => void;
};
export type Found = { provider: Provider; name: string; rdns: string; isQie: boolean };

const QIE_RDNS = "me.qiewallet";

type Announce = CustomEvent<{ info: { name: string; rdns: string }; provider: Provider }>;

/**
 * The wallets this browser has, QIE Wallet first. Wallets announce themselves (EIP-6963); `window.qie` is always
 * QIE Wallet. `window.ethereum` is used last, and never trusted to be QIE Wallet: QIE Wallet also says it is MetaMask.
 */
export async function findWallets(waitMs = 250): Promise<Found[]> {
  if (typeof window === "undefined") return [];
  const found = new Map<string, Found>();
  const onAnnounce = (e: Event) => {
    const d = (e as Announce).detail;
    if (d?.provider && d.info?.rdns) found.set(d.info.rdns, { provider: d.provider, name: d.info.name, rdns: d.info.rdns, isQie: d.info.rdns === QIE_RDNS });
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  await new Promise((r) => setTimeout(r, waitMs));
  window.removeEventListener("eip6963:announceProvider", onAnnounce);
  const w = window as unknown as { qie?: Provider; ethereum?: Provider };
  if (w.qie && !found.has(QIE_RDNS)) found.set(QIE_RDNS, { provider: w.qie, name: "QIE Wallet", rdns: QIE_RDNS, isQie: true });
  if (found.size === 0 && w.ethereum) found.set("injected", { provider: w.ethereum, name: "Browser wallet", rdns: "injected", isQie: false });
  return [...found.values()].sort((a, b) => Number(b.isQie) - Number(a.isQie));
}

export class WalletError extends Error {}

const code = (e: unknown) => (e as { code?: number })?.code;

/** Turns a wallet's refusal into a sentence a person can act on. */
function explain(e: unknown, fallback: string): WalletError {
  if (code(e) === 4001) return new WalletError("You said no in your wallet. Nothing happened.");
  if (code(e) === -32002) return new WalletError("Your wallet is already asking you something. Open it and answer.");
  return new WalletError(fallback);
}

/** What a wallet is told when it must add our chain: the public nodes, never a private or local address. */
const PUBLIC_RPCS = RPC_URLS.filter((u) => u.startsWith("https://")).length > 0 ? RPC_URLS.filter((u) => u.startsWith("https://")) : [...RPC_URLS];

let chosen: Found | null = null;

/** The wallet in use: the one picked this visit, or QIE Wallet if it is here, or the first one found. */
export async function wallet(): Promise<Found> {
  if (chosen) return chosen;
  const all = await findWallets();
  if (all.length === 0) throw new WalletError("No wallet was found in this browser. Install QIE Wallet, or use a passkey.");
  chosen = all[0];
  return chosen;
}

export async function connect(): Promise<{ address: Address; found: Found }> {
  const found = await wallet();
  let accounts: Address[];
  try {
    accounts = (await found.provider.request({ method: "eth_requestAccounts" })) as Address[];
  } catch (e) {
    throw explain(e, `${found.name} did not connect. Open it and try again.`);
  }
  if (!accounts?.[0]) throw new WalletError(`${found.name} gave no account. Unlock it and try again.`);
  return { address: accounts[0], found };
}

/** Puts the wallet on our chain, adding the chain if the wallet has never heard of it. Chain ids are compared as numbers. */
export async function ensureChain(p: Provider): Promise<void> {
  const current = parseInt((await p.request({ method: "eth_chainId" })) as string, 16);
  if (current === CHAIN.id) return;
  const chainId = `0x${CHAIN.id.toString(16)}`;
  const label = NETWORK === "testnet" ? "QIE Testnet" : "QIE Blockchain Mainnet";
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    if (code(e) !== 4902) throw explain(e, `Switch your wallet to ${label} and try again.`);
    try {
      await p.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId, chainName: label, nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: PUBLIC_RPCS, blockExplorerUrls: [CHAIN.explorer] }],
      });
    } catch (e2) {
      throw explain(e2, `Your wallet could not add ${label}.${NETWORK === "testnet" ? " In QIE Wallet, the test network is behind a switch in Settings." : ""}`);
    }
  }
  const after = parseInt((await p.request({ method: "eth_chainId" })) as string, 16);
  if (after !== CHAIN.id) throw new WalletError(`Switch your wallet to ${label} and try again.`);
}

export async function signMessage(p: Provider, address: Address, message: string): Promise<Hex> {
  const hex = `0x${Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  try {
    return (await p.request({ method: "personal_sign", params: [hex, address] })) as Hex;
  } catch (e) {
    throw explain(e, "Your wallet did not sign. Try again.");
  }
}

/** The account the wallet has open right now, without asking the person anything. */
export async function currentAddress(p: Provider): Promise<Address | null> {
  const a = (await p.request({ method: "eth_accounts" }).catch(() => [])) as Address[];
  return a?.[0] ?? null;
}

export async function sendTransaction(p: Provider, tx: { from: Address; to: Address; value: bigint; data: Hex; gas?: bigint }): Promise<Hex> {
  try {
    return (await p.request({
      method: "eth_sendTransaction",
      params: [{ from: tx.from, to: tx.to, value: `0x${tx.value.toString(16)}`, data: tx.data, ...(tx.gas ? { gas: `0x${tx.gas.toString(16)}` } : {}) }],
    })) as Hex;
  } catch (e) {
    throw explain(e, "Your wallet did not send it. No money moved.");
  }
}
