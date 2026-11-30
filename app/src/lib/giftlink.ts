import { type Address, type Hex, createWalletClient, fallback, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { publicClient, qie } from "./chain";
import { RPC_URLS } from "./config";

/**
 * A money link: QIE waiting at a fresh address whose key travels inside the link itself, after the "#".
 * Browsers never send that part to any server, so only the people holding the link can move the money:
 * the receiver collects it, or the sender takes it back. We never hold it and never see the key.
 */
export type GiftLink = { key: Hex; address: Address };

const STORE = "tn.links";

export function newGiftLink(): GiftLink {
  const key = generatePrivateKey();
  return { key, address: privateKeyToAccount(key).address };
}

export function linkUrl(origin: string, l: GiftLink): string {
  return `${origin}/c#${l.key.slice(2)}`;
}

export function parseFragment(hash: string): GiftLink | null {
  const h = hash.replace(/^#/, "");
  if (!/^[0-9a-f]{64}$/i.test(h)) return null;
  try {
    const key = `0x${h}` as Hex;
    return { key, address: privateKeyToAccount(key).address };
  } catch {
    return null;
  }
}

export type SavedLink = { key: Hex; address: Address; createdAt: number };

/** Links this browser made, kept only on this device so the sender can take an uncollected one back. */
export function savedLinks(): SavedLink[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "[]") as SavedLink[];
  } catch {
    return [];
  }
}

export function saveLink(l: GiftLink) {
  const all = savedLinks().filter((x) => x.address !== l.address);
  all.unshift({ ...l, createdAt: Math.floor(Date.now() / 1000) });
  localStorage.setItem(STORE, JSON.stringify(all.slice(0, 50)));
}

export function forgetLink(address: Address) {
  localStorage.setItem(STORE, JSON.stringify(savedLinks().filter((x) => x.address !== address)));
}

/**
 * Gas a collect is allowed. What a collect leaves behind at the link is at most the unused part of this fee, so a
 * balance no bigger than the fee is leftover change, not money to collect. Measured in gas rather than in QIE so it
 * stays right whatever QIE is worth.
 */
const COLLECT_GAS = 100_000n;

/**
 * Put into a link on top of the amount, so collecting it costs the receiver nothing: the link pays its own network
 * fee out of this, and the receiver gets at least the amount the sender chose. What is not used stays as dust.
 */
export async function collectAllowance(): Promise<bigint> {
  return (COLLECT_GAS * (await publicClient.getGasPrice()) * 12n) / 10n;
}

/** What can still be collected from a link: zero once it has been collected or taken back. */
export async function waitingAt(address: Address): Promise<bigint> {
  const [b, gasPrice] = await Promise.all([publicClient.getBalance({ address }), publicClient.getGasPrice()]);
  const leftover = (COLLECT_GAS * gasPrice * 12n) / 10n;
  return b <= leftover ? 0n : b;
}

/**
 * Moves everything waiting at the link's address to `to`. The link's own address pays the small network fee,
 * so the receiver needs nothing beforehand. Returns the amount that arrived, or 0 if nothing was there.
 */
export async function sweep(l: GiftLink, to: Address): Promise<bigint> {
  const account = privateKeyToAccount(l.key);
  const balance = await waitingAt(account.address);
  if (balance === 0n) return 0n;
  const gasPrice = ((await publicClient.getGasPrice()) * 12n) / 10n;
  // A plain address needs 21,000 gas; an account contract needs a little more to receive.
  const gas = await publicClient
    .estimateGas({ account: account.address, to, value: 1n })
    .then((g) => (g * 13n) / 10n)
    .catch(() => 60_000n);
  const fee = gas * gasPrice;
  if (balance <= fee) return 0n;
  const client = createWalletClient({ account, chain: qie, transport: fallback(RPC_URLS.map((u) => http(u))) });
  const value = balance - fee;
  const hash = await client.sendTransaction({ to, value, gas, gasPrice, type: "legacy" });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error("The money could not be moved. It is still waiting at the link.");
  return value;
}
