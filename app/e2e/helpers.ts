import { type BrowserContext, type Page, expect, test as base } from "@playwright/test";
import { type Address, createPublicClient, createWalletClient, fallback, http, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mkdirSync } from "node:fs";
import localDeployment from "../src/lib/deployment.json";
import testnetDeployment from "../src/lib/deployment-testnet.json";

/**
 * Where the tests run: the local copy of QIE mainnet (default), or QIE testnet when E2E_NETWORK=testnet.
 * On testnet the app must be built with NEXT_PUBLIC_NETWORK=testnet (script/testnet-prod.sh).
 */
export const TESTNET = process.env.E2E_NETWORK === "testnet";
export const deployment = TESTNET ? testnetDeployment : localDeployment;
export const RPC = TESTNET ? "https://rpc4testnet.qie.digital" : "http://127.0.0.1:8545";
export const chain = { id: TESTNET ? 1983 : 1990, name: TESTNET ? "QIE testnet" : "QIE fork", nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
export const pub = createPublicClient({ chain, transport: TESTNET ? fallback(["https://rpc4testnet.qie.digital", "https://rpc5testnet.qie.digital"].map((u) => http(u, { retryCount: 5, retryDelay: 800, timeout: 30_000, batch: { batchSize: 25, wait: 16 } }))) : http(RPC) });

/**
 * The account that plays "a friend" or "an exchange" sending QIE: an Anvil test key on the local chain, and on
 * testnet the throwaway deployer funded from the faucet (its key comes from the environment, never from a file here).
 */
const friendKey = TESTNET ? (process.env.TESTNET_DEPLOYER_KEY as `0x${string}`) : "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba";
if (TESTNET && !friendKey) throw new Error("Set TESTNET_DEPLOYER_KEY to run the tests on testnet.");
const friendTransport = TESTNET
  ? fallback(["https://rpc4testnet.qie.digital", "https://rpc5testnet.qie.digital"].map((u) => http(u, { retryCount: 5, retryDelay: 800, timeout: 30_000 })))
  : http(RPC);
const friend = createWalletClient({ chain, transport: friendTransport, account: privateKeyToAccount(friendKey) });
export const friendAddress = friend.account.address;

/**
 * Amounts in the tests are written for today's mainnet price of about $0.17 a QIE. Testnet's stand-in price is
 * $5,000, so the same dollar value is about 30,000 times fewer QIE.
 */
const TESTNET_SCALE = 29_400n;

export async function sendQie(to: Address, qie: string) {
  let value = parseEther(qie);
  if (TESTNET) value /= TESTNET_SCALE;
  // on the local chain, keep the friend in funds across many runs
  else if ((await pub.getBalance({ address: friend.account.address })) < parseEther("5000")) {
    await pub.request({ method: "anvil_setBalance" as never, params: [friend.account.address, "0xD3C21BCECCEDA1000000"] as never });
  }
  const hash = await friend.sendTransaction({ to, value, ...(TESTNET ? { type: "legacy" as const } : {}) });
  await pub.waitForTransactionReceipt({ hash });
}

/** Gives the browser a passkey device that confirms the user the way Face ID would. */
export async function addPasskeyDevice(context: BrowserContext, page: Page, verified = true) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: verified,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

type Fixtures = { problems: string[]; expected: RegExp[]; shot: (name: string) => Promise<void> };

/** Every test fails if the page logs an error, throws, or a request fails: a quiet console is part of passing. */
export const test = base.extend<Fixtures>({
  // A test that provokes a refusal on purpose lists the browser's log line for it here.
  expected: async ({}, use) => {
    await use([]);
  },
  problems: async ({ page, expected }, use) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`console: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("requestfailed", (r) => {
      const why = r.failure()?.errorText ?? "";
      if (!why.includes("ERR_ABORTED")) problems.push(`requestfailed: ${r.url()} ${why}`);
    });
    await use(problems);
    // QIE's testnet nodes answer at most about ten requests at once and turn the rest away with a 503 that carries no
    // cross-site header, so the browser reports it as a blocked request. The app retries and goes on; this is the
    // node's limit, measured directly (29 of 40 parallel requests refused), not a fault in the product.
    const nodeLimit = /rpc[45]testnet\.qie\.digital|^console: Failed to load resource: net::ERR_FAILED$/;
    const unexpected = problems.filter((p) => !expected.some((re) => re.test(p)) && !(TESTNET && nodeLimit.test(p)));
    expect(unexpected, "the browser console must stay clean").toEqual([]);
  },
  shot: async ({ page }, use, info) => {
    const dir = `e2e/shots/${info.project.name}`;
    mkdirSync(dir, { recursive: true });
    await use(async (name: string) => {
      // A full-page capture keeps "sticky" bars where the viewport was, drawn over the content.
      // Put the tab bar in the flow for the picture so the whole screen is visible.
      const tag = await page.addStyleTag({ content: ".tabbar { position: static !important; }" });
      await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
      await tag.evaluate((el) => (el as Element).remove());
    });
  },
});

export { expect };
export const uniqueHandle = (prefix: string) => `${prefix}${Date.now().toString(36).slice(-6)}${Math.floor(Math.random() * 36).toString(36)}`;

const testZoneAbi = [
  { type: "function", name: "register", stateMutability: "nonpayable", inputs: [{ name: "name", type: "string" }], outputs: [] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "name", type: "string" }, { name: "to", type: "address" }], outputs: [] },
] as const;

/** Testnet only: the friend takes a `.qie` name in the stand-in registry, as someone would buy one on mainnet. */
export async function testnetRegisterName(name: string) {
  const hash = await friend.writeContract({ address: deployment.zone as Address, abi: testZoneAbi, functionName: "register", args: [name], type: "legacy", gas: 200_000n });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`registering ${name} on the testnet registry failed: ${hash}`);
}

/** Testnet only: the friend passes a name it holds to someone else. */
export async function testnetTransferName(name: string, to: Address) {
  const hash = await friend.writeContract({ address: deployment.zone as Address, abi: testZoneAbi, functionName: "transfer", args: [name, to], type: "legacy", gas: 200_000n });
  await pub.waitForTransactionReceipt({ hash });
}

/**
 * Gives the page a browser wallet that announces itself as QIE Wallet does (EIP-6963 `me.qiewallet`, and
 * `window.qie`), backed by a throwaway key held here in the test. It answers the way the integration guide says
 * QIE Wallet answers: lowercase chain id, `isMetaMask` true, and "no" as error 4001. `asked` records every message
 * and transaction the page asked for, so a test can check what a person would have been shown.
 */
export async function addTestWallet(context: BrowserContext, key: `0x${string}`) {
  const account = privateKeyToAccount(key);
  const client = createWalletClient({ chain, transport: friendTransport, account });
  const state = { sayNo: false, asked: [] as { method: string; text?: string; to?: string; value?: bigint; gas?: bigint }[] };
  await context.exposeFunction("__tnWallet", async (method: string, params: unknown[]) => {
    try {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return { result: [account.address] };
        case "eth_chainId":
          return { result: `0x${chain.id.toString(16)}` };
        case "wallet_switchEthereumChain":
          return { result: null };
        case "personal_sign": {
          const raw = params[0] as `0x${string}`;
          state.asked.push({ method, text: Buffer.from(raw.slice(2), "hex").toString() });
          if (state.sayNo) return { error: { code: 4001, message: "User rejected the request." } };
          return { result: await account.signMessage({ message: { raw } }) };
        }
        case "eth_sendTransaction": {
          const tx = params[0] as { to: Address; value?: string; data?: `0x${string}`; gas?: string };
          state.asked.push({ method, to: tx.to, value: BigInt(tx.value ?? "0x0"), gas: tx.gas ? BigInt(tx.gas) : undefined });
          if (state.sayNo) return { error: { code: 4001, message: "User rejected the request." } };
          // like a real wallet, use the gas limit the page asked for when it gives one
          return { result: await client.sendTransaction({ to: tx.to, value: BigInt(tx.value ?? "0x0"), data: tx.data, ...(tx.gas ? { gas: BigInt(tx.gas) } : {}), ...(TESTNET ? { type: "legacy" as const } : {}) }) };
        }
        default:
          return { error: { code: 4200, message: `${method} is not supported` } };
      }
    } catch (e) {
      return { error: { code: -32603, message: (e as Error).message } };
    }
  });
  await context.addInitScript(() => {
    const bridge = (window as unknown as { __tnWallet: (m: string, p: unknown[]) => Promise<{ result?: unknown; error?: { code: number; message: string } }> }).__tnWallet;
    const provider = {
      isMetaMask: true,
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        const r = await bridge(method, params ?? []);
        if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
        return r.result;
      },
      on: () => undefined,
      removeListener: () => undefined,
    };
    (window as unknown as { qie: unknown }).qie = provider;
    const announce = () =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "0b8d2c3e-6d1f-4f0a-9d55-7c1f2a1b9e10", name: "QIE Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "me.qiewallet" }, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  return { address: account.address, state };
}
