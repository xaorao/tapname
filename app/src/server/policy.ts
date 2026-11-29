import { type Address, type Hex, decodeFunctionData, isAddressEqual, size, slice, toFunctionSelector } from "viem";
import { campaignsAbi, checkoutAbi, erc20Abi, escrowAbi, factoryAbi, streamsAbi, walletAbi } from "../lib/abi";
import { type Call, type UserOp, decodeCalls } from "../lib/userop";

/**
 * What the relayer will pay gas for. Anything not listed here is refused.
 * The relayer can never move a user's money: it only decides whether to pay for a call the user signed.
 */
export type PolicyContext = {
  factory: Address;
  checkout: Address;
  /** The escrow contract, if deployed. */
  escrow?: Address;
  /** The all-or-nothing funding contract, if deployed. */
  campaigns?: Address;
  /** The pay-over-time contract, if deployed. */
  streams?: Address;
  qusdc: Address;
  paymaster: Address;
  /** Current gas price on the chain, in wei. */
  gasPrice: bigint;
};

export type Verdict = { ok: true; kinds: string[] } | { ok: false; reason: string };

export const LIMITS = {
  maxCalls: 4,
  maxCallGas: 2_500_000n,
  maxVerificationGas: 1_000_000n,
  maxPreVerificationGas: 100_000n,
  /** An operation may offer at most this many times the current gas price. */
  maxFeeMultiple: 5n,
  maxOwnersAtCreation: 2,
} as const;

const sel = (abi: readonly unknown[], name: string) => {
  const item = (abi as { type: string; name?: string }[]).find((i) => i.type === "function" && i.name === name);
  if (!item) throw new Error(`no function ${name}`);
  return toFunctionSelector(item as never);
};

const CHECKOUT_PAYABLE = [sel(checkoutAbi, "payNative"), sel(checkoutAbi, "paySwap")];
const CHECKOUT_FREE = [sel(checkoutAbi, "payQusdc"), sel(checkoutAbi, "setTerms")];
const SELF = [
  sel(walletAbi, "addOwnerPublicKey"),
  sel(walletAbi, "addOwnerAddress"),
  sel(walletAbi, "removeOwnerAtIndex"),
  sel(walletAbi, "removeLastOwner"),
];
const ESCROW_OPEN = sel(escrowAbi, "open");
const ESCROW_FREE = ["release", "claim", "cancel", "refund", "expire", "withdraw"].map((n) => sel(escrowAbi, n));
const CAMPAIGN_PLEDGE = sel(campaignsAbi, "pledge");
const CAMPAIGN_FREE = ["create", "cancel", "settle", "settleMany", "refund", "withdraw"].map((n) => sel(campaignsAbi, n));
const STREAM_OPEN = sel(streamsAbi, "open");
const STREAM_FREE = ["claim", "stop", "withdraw"].map((n) => sel(streamsAbi, n));
const APPROVE = sel(erc20Abi, "approve");
const TRANSFER = sel(erc20Abi, "transfer");

function classify(c: Call, sender: Address, ctx: PolicyContext): string | null {
  const selector = size(c.data) >= 4 ? slice(c.data, 0, 4) : null;

  if (isAddressEqual(c.target, ctx.checkout)) {
    if (selector && CHECKOUT_PAYABLE.includes(selector)) return c.value > 0n ? "pay" : null;
    if (selector && CHECKOUT_FREE.includes(selector)) return c.value === 0n ? "checkout" : null;
    return null;
  }

  if (ctx.escrow && isAddressEqual(c.target, ctx.escrow)) {
    if (selector === ESCROW_OPEN) return c.value > 0n ? "escrow-open" : null;
    return selector && ESCROW_FREE.includes(selector) && c.value === 0n ? "escrow" : null;
  }

  if (ctx.campaigns && isAddressEqual(c.target, ctx.campaigns)) {
    if (selector === CAMPAIGN_PLEDGE) return c.value > 0n ? "pledge" : null;
    return selector && CAMPAIGN_FREE.includes(selector) && c.value === 0n ? "campaign" : null;
  }

  if (ctx.streams && isAddressEqual(c.target, ctx.streams)) {
    if (selector === STREAM_OPEN) return c.value > 0n ? "stream-open" : null;
    return selector && STREAM_FREE.includes(selector) && c.value === 0n ? "stream" : null;
  }

  if (isAddressEqual(c.target, ctx.qusdc)) {
    if (c.value !== 0n || !selector) return null;
    if (selector === APPROVE) {
      const { args } = decodeFunctionData({ abi: erc20Abi, data: c.data });
      return isAddressEqual(args![0] as Address, ctx.checkout) ? "approve" : null;
    }
    return selector === TRANSFER ? "transfer" : null;
  }

  if (isAddressEqual(c.target, sender)) {
    return selector && SELF.includes(selector) && c.value === 0n ? "keys" : null;
  }

  // Sending the account's own QIE somewhere with no call attached, for example to an exchange.
  if (!selector && c.value > 0n && !isAddressEqual(c.target, ctx.paymaster) && !isAddressEqual(c.target, ctx.factory)) {
    return "transfer";
  }
  return null;
}

/** Checks everything that can be checked without reading the chain. */
export function checkOperation(op: UserOp, ctx: PolicyContext): Verdict {
  if (op.callGasLimit > LIMITS.maxCallGas) return no("call gas above the ceiling");
  if (op.verificationGasLimit > LIMITS.maxVerificationGas) return no("verification gas above the ceiling");
  if (op.preVerificationGas > LIMITS.maxPreVerificationGas) return no("pre-verification gas above the ceiling");
  if (op.maxFeePerGas > ctx.gasPrice * LIMITS.maxFeeMultiple) return no("gas price offered is far above the chain's");
  if (op.maxPriorityFeePerGas > op.maxFeePerGas) return no("priority fee above the fee cap");

  if (size(op.initCode) > 0) {
    if (size(op.initCode) < 24 || !isAddressEqual(slice(op.initCode, 0, 20) as Address, ctx.factory)) {
      return no("accounts may only be created by the product's factory");
    }
    try {
      const d = decodeFunctionData({ abi: factoryAbi, data: slice(op.initCode, 20) });
      if (d.functionName !== "createAccount") return no("unexpected factory call");
      const [owners, nonce] = d.args;
      if (nonce !== 0n) return no("unexpected account number");
      if (owners.length < 1 || owners.length > LIMITS.maxOwnersAtCreation) return no("unexpected number of owners");
      for (const o of owners) if (size(o) !== 64 && size(o) !== 32) return no("malformed owner");
    } catch {
      return no("malformed account creation");
    }
  }

  let calls: Call[];
  try {
    calls = decodeCalls(op.callData);
  } catch {
    return no("the account may only be asked to execute calls");
  }
  if (calls.length === 0 || calls.length > LIMITS.maxCalls) return no("too many calls in one operation");

  const kinds: string[] = [];
  for (const c of calls) {
    let kind: string | null = null;
    try {
      kind = classify(c, op.sender, ctx);
    } catch {
      kind = null;
    }
    if (!kind) return no(`a call to ${c.target} is not something the relayer pays for`);
    kinds.push(kind);
  }
  return { ok: true, kinds };
}

const no = (reason: string): Verdict => ({ ok: false, reason });

export type Usage = { senderHour: number; senderDay: number; ipHour: number; allDay: number };

const limit = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isInteger(v) && v > 0 ? v : fallback;
};

/** Sponsored requests allowed per account and per connection. Each can be raised or lowered through the environment. */
export const RATE = {
  senderHour: limit("RATE_SENDER_HOUR", 30),
  senderDay: limit("RATE_SENDER_DAY", 150),
  ipHour: limit("RATE_IP_HOUR", 60),
  allDay: limit("RATE_ALL_DAY", 20_000),
} as const;

export function checkRate(u: Usage): Verdict {
  if (u.senderHour >= RATE.senderHour) return no("this account has reached its hourly limit");
  if (u.senderDay >= RATE.senderDay) return no("this account has reached its daily limit");
  if (u.ipHour >= RATE.ipHour) return no("too many requests from this connection");
  if (u.allDay >= RATE.allDay) return no("the relayer has reached its daily budget");
  return { ok: true, kinds: [] };
}

export type { Hex };
