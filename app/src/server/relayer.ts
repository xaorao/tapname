import "server-only";
import {
  type Address,
  type Hex,
  BaseError,
  ContractFunctionRevertedError, InsufficientFundsError,
  concatHex,
  createWalletClient,
  decodeFunctionData,
  encodeAbiParameters,
  fallback,
  http,
  isAddressEqual,
  parseEventLogs,
  size,
  slice,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { entryPointAbi, factoryAbi, paymasterAbi, receiptsAbi } from "@/lib/abi";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, IMPLEMENTATION_SLOT, RPC_URLS, WALLET_PROXY_CODE } from "@/lib/config";
import { type UserOp, hasPaymaster } from "@/lib/userop";
import { db, now } from "./db";
import { env } from "./env";
import { checkOperation, checkRate, type PolicyContext } from "./policy";
import { ipKey } from "./ipkey";
import { enqueueTrace } from "./activity";
import { holdSlots } from "./slotholds";
import { decodeCalls } from "@/lib/userop";

/** How long a sponsorship approval stays valid. Short, so an approval cannot be held and used later. */
const SPONSOR_TTL = 180;

/** What a person is told when the money we keep for network fees has run out. Their own money never moved. */
export const OUT_OF_GAS = "We cannot pay the network fee right now, so nothing was sent and no money moved. Please try again in a few minutes.";

export class RelayError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const relayerAccount = () => privateKeyToAccount(env.relayerKey());
const sponsorAccount = () => privateKeyToAccount(env.sponsorKey());

const wallet = () =>
  createWalletClient({
    account: relayerAccount(),
    chain: qie,
    transport: fallback(RPC_URLS.map((u) => http(u, { timeout: 20_000, retryCount: 3, retryDelay: 400 }))),
  });

async function policyContext(): Promise<PolicyContext> {
  return {
    factory: ADDR.factory,
    checkout: ADDR.checkout,
    escrow: ADDR.escrow,
    campaigns: ADDR.campaigns,
    streams: ADDR.streams,
    qusdc: ADDR.qusdc,
    paymaster: ADDR.paymaster,
    gasPrice: await publicClient.getGasPrice(),
  };
}

/**
 * The sender must be an account made by the product's factory: either one that exists and is the unmodified proxy
 * pointing at the product's wallet code, or one that this operation creates at exactly the address the factory gives.
 * Without this, any contract that copies the wallet's function names could have its gas paid.
 */
async function assertGenuineAccount(op: UserOp) {
  if (size(op.initCode) > 0) {
    const d = decodeFunctionData({ abi: factoryAbi, data: slice(op.initCode, 20) });
    const [owners, nonce] = d.args as [Hex[], bigint];
    const predicted = await publicClient.readContract({
      address: ADDR.factory,
      abi: factoryAbi,
      functionName: "getAddress",
      args: [owners, nonce],
    });
    if (!isAddressEqual(predicted, op.sender)) throw new RelayError("the account address does not match its keys");
    return;
  }
  const [code, impl] = await Promise.all([
    publicClient.getCode({ address: op.sender }),
    publicClient.getStorageAt({ address: op.sender, slot: IMPLEMENTATION_SLOT }),
  ]);
  if (!code || code.toLowerCase() !== WALLET_PROXY_CODE) throw new RelayError("the sender is not an account of this product");
  const implAddress = ("0x" + (impl ?? "0x").slice(-40)) as Address;
  if (!isAddressEqual(implAddress, ADDR.walletImplementation)) {
    throw new RelayError("this account runs code the relayer does not recognise");
  }
}

function usage(sender: Address, ip: string) {
  const t = now();
  const count = (where: string, ...args: (string | number)[]) =>
    (db().prepare(`SELECT COUNT(*) AS n FROM relay_log WHERE kind = 'sponsor' AND ${where}`).get(...args) as { n: number }).n;
  return {
    senderHour: count("sender = ? AND at > ?", sender.toLowerCase(), t - 3600),
    senderDay: count("sender = ? AND at > ?", sender.toLowerCase(), t - 86400),
    ipHour: count("ip = ? AND at > ?", ipKey(ip), t - 3600),
    allDay: count("at > ?", t - 86400),
  };
}

function log(sender: Address, ip: string, kind: string, txHash?: Hex, gasCost?: bigint) {
  db()
    .prepare("INSERT INTO relay_log (sender, ip, kind, tx_hash, gas_cost, at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(sender.toLowerCase(), ipKey(ip), kind, txHash ?? null, gasCost?.toString() ?? null, now());
}

/** Approve paying gas for an operation, if it is on the allow-list and within limits. */
export async function sponsor(op: UserOp, ip: string): Promise<{ paymasterAndData: Hex; validUntil: number }> {
  const verdict = checkOperation(op, await policyContext());
  if (!verdict.ok) throw new RelayError(verdict.reason, 403);
  await assertGenuineAccount(op);
  // a place that has run out (a booking time, a seat, a ticket, a product's last copy), or is being paid for by
  // someone else right now, is refused before anything is signed
  await holdSlots(op.sender, decodeCalls(op.callData));
  const rate = checkRate(usage(op.sender, ip));
  if (!rate.ok) throw new RelayError(rate.reason, 429);

  const validUntil = now() + SPONSOR_TTL;
  const window = encodeAbiParameters([{ type: "uint48" }, { type: "uint48" }], [validUntil, 0]);
  const unsigned: UserOp = { ...op, paymasterAndData: concatHex([ADDR.paymaster, window, ("0x" + "00".repeat(65)) as Hex]), signature: "0x" };
  const hash = await publicClient.readContract({
    address: ADDR.paymaster,
    abi: paymasterAbi,
    functionName: "getHash",
    args: [unsigned, validUntil, 0],
  });
  const signature = await sponsorAccount().signMessage({ message: { raw: hash } });
  log(op.sender, ip, "sponsor");
  return { paymasterAndData: concatHex([ADDR.paymaster, window, signature]), validUntil };
}

let queue: Promise<unknown> = Promise.resolve();
/** Submissions go one at a time so the relayer's own transaction numbers never collide. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * A transaction the server sends on its own account, in the same single file as relayed operations. Used only for
 * calls that anyone may make and that cannot move money anywhere but to its rightful owner.
 */
export function keeperWrite(request: Parameters<ReturnType<typeof wallet>["writeContract"]>[0]): Promise<Hex> {
  return serial(async () => {
    const hash = await wallet().writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
    enqueueTrace(hash);
    return hash;
  });
}

export type SendResult = {
  txHash: Hex;
  success: boolean;
  receiptIds: string[];
  gasCost: string;
  reason?: string;
};

function explain(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError && r.data?.errorName === "FailedOp") {
      return String(r.data.args?.[1] ?? "operation refused");
    }
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : "unknown error";
}

/** Submit a signed operation. The relayer only delivers it; any change to it would break the user's signature. */
export async function send(op: UserOp, ip: string): Promise<SendResult> {
  if (hasPaymaster(op)) {
    if (!isAddressEqual(slice(op.paymasterAndData, 0, 20) as Address, ADDR.paymaster)) {
      throw new RelayError("unknown sponsor", 403);
    }
    const verdict = checkOperation(op, await policyContext());
    if (!verdict.ok) throw new RelayError(verdict.reason, 403);
  }
  const rate = checkRate({ ...usage(op.sender, ip), senderHour: 0, senderDay: 0 });
  if (!rate.ok) throw new RelayError(rate.reason, 429);

  const account = relayerAccount();
  return serial(async () => {
    try {
      await publicClient.simulateContract({
        address: ADDR.entryPoint,
        abi: entryPointAbi,
        functionName: "handleOps",
        args: [[op], account.address],
        account,
      });
    } catch (e) {
      const why = explain(e);
      if (/AA31|deposit too low/i.test(why)) {
        console.error(`OPERATOR: the gas sponsor's deposit at the EntryPoint is too low; top it up (${why})`);
        throw new RelayError(OUT_OF_GAS, 503);
      }
      throw new RelayError(why, 422);
    }

    const gasPrice = await publicClient.getGasPrice();
    // The gas limit covers every limit the account signed. QIE charges at least half of a transaction's limit
    // whatever it uses (about 0.002 QIE, well under a tenth of a cent, per payment on mainnet), but a node's gas
    // estimate cannot be used to lower it: handleOps succeeds even when the payment inside it runs out of gas, so
    // an estimate finds a limit at which the payment fails. Measured on mainnet, 2026-11-29.
    const gas = op.callGasLimit + op.verificationGasLimit * 3n + op.preVerificationGas + 200_000n;
    let txHash: Hex;
    try {
      txHash = await wallet().writeContract({
        address: ADDR.entryPoint,
        abi: entryPointAbi,
        functionName: "handleOps",
        args: [[op], account.address],
        gas,
        gasPrice,
        type: "legacy",
      });
    } catch (e) {
      // Our own wallet for network fees is empty. Nothing was sent, so nothing of the person's moved.
      if (e instanceof BaseError && e.walk((x) => x instanceof InsufficientFundsError)) {
        console.error(`OPERATOR: the relayer ${account.address} cannot pay network fees; refill it`);
        throw new RelayError(OUT_OF_GAS, 503);
      }
      throw e;
    }
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 90_000 });
    const ops = parseEventLogs({ abi: entryPointAbi, logs: receipt.logs, eventName: "UserOperationEvent" });
    const recorded = parseEventLogs({ abi: receiptsAbi, logs: receipt.logs, eventName: "Recorded" });
    const success = receipt.status === "success" && ops.length === 1 && ops[0].args.success;
    // Some QIE nodes (testnet) leave `effectiveGasPrice` out of receipts; the price this transaction offered is the same
    // figure for a legacy transaction.
    const gasCost = receipt.gasUsed * (receipt.effectiveGasPrice || gasPrice);
    log(op.sender, ip, success ? "sent" : "failed", txHash, gasCost);
    enqueueTrace(txHash);
    return {
      txHash,
      success,
      receiptIds: recorded.map((r) => r.args.id.toString()),
      gasCost: gasCost.toString(),
      reason: success ? undefined : "the call inside the operation reverted",
    };
  });
}
