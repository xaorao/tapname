"use client";

import { type Address, type Hex, isAddressEqual, parseEventLogs } from "viem";
import { entryPointAbi, receiptsAbi, walletAbi } from "./abi";
import { publicClient } from "./chain";
import { ADDR } from "./config";
import { WalletError, connect, ensureChain, sendTransaction } from "./injected";
import { signWithPasskey } from "./passkey";
import {
  type Call,
  type PublicKey,
  type UserOp,
  encodeCalls,
  encodePasskeySignature,
  gasLimits,
  initCodeFor,
  ownerBytes,
  toJson,
  userOpHash,
} from "./userop";

/** Who approves: a passkey that owns a Tapname account, or a browser wallet (QIE Wallet) paying from its own address. */
export type Signer = { wallet: Address; credentialId: string; publicKey: PublicKey; kind?: "passkey" | "wallet" };

export type SendResult = { txHash: Hex; success: boolean; receiptIds: string[]; reason?: string };

export class SendError extends Error {
  constructor(
    message: string,
    public stage: "prepare" | "sponsor" | "sign" | "submit",
    /** Receipts of the calls that had already gone through when a later one stopped. Only a wallet can stop part-way. */
    public done: string[] = [],
    public sent = 0,
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown, stage: SendError["stage"]): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new SendError("We could not reach the server. Check your connection and try again.", stage);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new SendError(json.error || "The request was refused.", stage);
  return json as T;
}

/** Which owner slot of the account this passkey sits in. A brand-new account's first passkey is slot 0. */
async function ownerIndexOf(s: Signer, deployed: boolean): Promise<bigint> {
  if (!deployed) return 0n;
  const mine = ownerBytes(s.publicKey).toLowerCase();
  const next = await publicClient.readContract({ address: s.wallet, abi: walletAbi, functionName: "nextOwnerIndex" });
  for (let i = 0n; i < next; i++) {
    const o = await publicClient.readContract({ address: s.wallet, abi: walletAbi, functionName: "ownerAtIndex", args: [i] });
    if (o.toLowerCase() === mine) return i;
  }
  throw new SendError("This passkey is no longer one of the account's keys.", "prepare");
}

/**
 * Has the account make `calls`, approved once with the passkey. The relayer pays the gas and only delivers the
 * signed request; the bytes shown to the user, signed, and executed are the same.
 */
export async function sendCalls(s: Signer, calls: Call[], onStage?: (stage: "approve" | "sending") => void): Promise<SendResult> {
  if (s.kind === "wallet") return sendFromWallet(s.wallet, calls, onStage);
  let op: UserOp;
  let ownerIndex: bigint;
  try {
    const [code, nonce, gasPrice] = await Promise.all([
      publicClient.getCode({ address: s.wallet }),
      publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "getNonce", args: [s.wallet, 0n] }),
      publicClient.getGasPrice(),
    ]);
    const deployed = !!code && code !== "0x";
    ownerIndex = await ownerIndexOf(s, deployed);
    op = {
      sender: s.wallet,
      nonce,
      initCode: deployed ? "0x" : initCodeFor([ownerBytes(s.publicKey)]),
      callData: encodeCalls(calls),
      ...gasLimits(calls.length, !deployed),
      maxFeePerGas: gasPrice * 2n,
      maxPriorityFeePerGas: gasPrice,
      paymasterAndData: "0x",
      signature: "0x",
    };
  } catch (e) {
    if (e instanceof SendError) throw e;
    throw new SendError("We could not read the chain just now. Please try again.", "prepare");
  }

  const sponsored = await post<{ paymasterAndData: Hex }>("/api/relay/sponsor", { op: toJson(op) }, "sponsor");
  op.paymasterAndData = sponsored.paymasterAndData;

  onStage?.("approve");
  let assertion;
  try {
    assertion = await signWithPasskey(userOpHash(op), s.credentialId);
  } catch (e) {
    throw new SendError((e as Error).message, "sign");
  }
  op.signature = encodePasskeySignature(ownerIndex, assertion);

  onStage?.("sending");
  const result = await post<SendResult>("/api/relay/send", { op: toJson(op) }, "submit");
  if (!result.success) throw new SendError(result.reason || "The payment did not go through. No money moved.", "submit");
  return result;
}

/**
 * The same calls, made by a browser wallet from its own address. The wallet shows each call and the person confirms
 * it there; the wallet pays the gas. A plain wallet cannot join calls into one, so each is confirmed in turn and the
 * next is only asked for once the one before it is on the chain.
 */
const partDone = (done: number, of: number) => `${done} of ${of} parts had already gone through and stay paid.`;

async function sendFromWallet(from: Address, calls: Call[], onStage?: (stage: "approve" | "sending") => void): Promise<SendResult> {
  let provider;
  try {
    const c = await connect();
    if (!isAddressEqual(c.address, from)) {
      throw new WalletError(`Your wallet is on another account. Switch it to ${from.slice(0, 6)}…${from.slice(-4)}, or sign out and sign in with this one.`);
    }
    provider = c.found.provider;
    await ensureChain(provider);
  } catch (e) {
    throw new SendError((e as Error).message, "prepare");
  }
  const receiptIds: string[] = [];
  let txHash: Hex = "0x";
  for (const [i, call] of calls.entries()) {
    // Ask the chain first, so a payment that would fail is explained here and never reaches the wallet.
    try {
      await publicClient.call({ account: from, to: call.target, value: call.value, data: call.data });
    } catch (e) {
      const why = (e as { shortMessage?: string }).shortMessage ?? "";
      const text = /insufficient|exceeds the balance/i.test(why) ? "Your wallet does not hold enough QIE for this and its gas." : `This would not go through${i > 0 ? "" : ", so nothing was sent"}.${why ? ` (${why})` : ""}`;
      throw new SendError(i > 0 ? `${text} ${partDone(i, calls.length)}` : text, "prepare", receiptIds, i);
    }
    // The network fee is paid from the wallet. Work it out here, without a price, so the figure is what the call
    // needs and not what the wallet happens to be able to afford (a node caps its estimate at the balance, and a
    // payment sent with that cap runs out of gas and still costs the fee). Then make sure the wallet can pay it.
    let gas: bigint;
    try {
      const [estimate, price, balance] = await Promise.all([
        publicClient.estimateGas({ account: from, to: call.target, value: call.value, data: call.data }),
        publicClient.getGasPrice(),
        publicClient.getBalance({ address: from }),
      ]);
      // The node's estimate has come in too low for an exchange swap (135,230 estimated; it needed more). QIE charges
      // at least half the limit whatever is used, so a limit of twice the estimate costs about the estimate itself.
      gas = estimate * 2n;
      if (balance < call.value + gas * price) {
        const text = call.value > 0n ? "Your wallet does not hold enough QIE for this and its network fee." : "Your wallet needs a little QIE for the network fee, which is under one cent.";
        throw new SendError(i > 0 ? `${text} ${partDone(i, calls.length)}` : `${text} Nothing was sent.`, "prepare", receiptIds, i);
      }
    } catch (e) {
      if (e instanceof SendError) throw e;
      throw new SendError(i > 0 ? `This would not go through. ${partDone(i, calls.length)}` : "This would not go through, so nothing was sent.", "prepare", receiptIds, i);
    }
    onStage?.("approve");
    try {
      txHash = await sendTransaction(provider, { from, to: call.target, value: call.value, data: call.data, gas });
    } catch (e) {
      throw new SendError(i > 0 ? `${(e as Error).message.replace(" Nothing happened.", "").replace(" No money moved.", "")} ${partDone(i, calls.length)}` : (e as Error).message, "sign", receiptIds, i);
    }
    onStage?.("sending");
    let receipt;
    try {
      receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 120_000 });
    } catch {
      throw new SendError("Your wallet sent it, but the network has not confirmed it yet. Check your wallet before trying again.", "submit", receiptIds, i);
    }
    if (receipt.status !== "success") throw new SendError(i > 0 ? `The network refused this part. ${partDone(i, calls.length)}` : "The network refused it. No money moved.", "submit", receiptIds, i);
    for (const l of parseEventLogs({ abi: receiptsAbi, eventName: "Recorded", logs: receipt.logs })) {
      if (isAddressEqual(l.address, ADDR.receipts)) receiptIds.push(l.args.id.toString());
    }
  }
  return { txHash, success: true, receiptIds };
}
