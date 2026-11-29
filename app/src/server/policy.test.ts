import { describe, expect, it } from "vitest";
import { type Address, type Hex, concatHex, encodeFunctionData, parseEther } from "viem";
import { campaignsAbi, checkoutAbi, erc20Abi, escrowAbi, factoryAbi, streamsAbi, walletAbi } from "../lib/abi";
import { type Call, type UserOp, encodeCalls } from "../lib/userop";
import { LIMITS, RATE, checkOperation, checkRate, type PolicyContext } from "./policy";

const ctx: PolicyContext = {
  factory: "0x00000000000000000000000000000000000000f1",
  checkout: "0x00000000000000000000000000000000000000c1",
  escrow: "0x00000000000000000000000000000000000000c2",
  campaigns: "0x00000000000000000000000000000000000000c3",
  streams: "0x00000000000000000000000000000000000000c4",
  qusdc: "0x00000000000000000000000000000000000000d1",
  paymaster: "0x00000000000000000000000000000000000000e1",
  gasPrice: 1_125_000_000n,
};
const SENDER: Address = "0x00000000000000000000000000000000000000a1";
const STRANGER: Address = "0x00000000000000000000000000000000000000b9";
const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
const PAY = { name: "anish", payee: STRANGER, ref: ZERO32, memoHash: ZERO32, affiliate: "0x0000000000000000000000000000000000000000" as Address };

const payNative = (value = parseEther("1")): Call => ({
  target: ctx.checkout,
  value,
  data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [PAY] }),
});

function op(calls: Call[], over: Partial<UserOp> = {}): UserOp {
  return {
    sender: SENDER,
    nonce: 0n,
    initCode: "0x",
    callData: encodeCalls(calls),
    callGasLimit: 800_000n,
    verificationGasLimit: 450_000n,
    preVerificationGas: 60_000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymasterAndData: "0x",
    signature: "0x",
    ...over,
  };
}

const refused = (o: UserOp) => {
  const v = checkOperation(o, ctx);
  expect(v.ok).toBe(false);
  return v.ok ? "" : v.reason;
};

describe("relayer allow-list (R1)", () => {
  it("pays for a payment through the checkout", () => {
    expect(checkOperation(op([payNative()]), ctx)).toEqual({ ok: true, kinds: ["pay"] });
  });

  it("pays for approve-then-pay in QUSDC as one batch", () => {
    const approve: Call = {
      target: ctx.qusdc,
      value: 0n,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [ctx.checkout, 5_000_000n] }),
    };
    const pay: Call = {
      target: ctx.checkout,
      value: 0n,
      data: encodeFunctionData({ abi: checkoutAbi, functionName: "payQusdc", args: [PAY, 5_000_000n] }),
    };
    expect(checkOperation(op([approve, pay]), ctx)).toEqual({ ok: true, kinds: ["approve", "checkout"] });
  });

  it("pays for managing the account's own keys", () => {
    const add: Call = {
      target: SENDER,
      value: 0n,
      data: encodeFunctionData({ abi: walletAbi, functionName: "addOwnerPublicKey", args: [ZERO32, ZERO32] }),
    };
    expect(checkOperation(op([add]), ctx)).toEqual({ ok: true, kinds: ["keys"] });
  });

  it("pays for sending the account's own QIE out with no call attached", () => {
    expect(checkOperation(op([{ target: STRANGER, value: 1n, data: "0x" }]), ctx).ok).toBe(true);
  });

  it("refuses a call to any other contract", () => {
    const call: Call = { target: STRANGER, value: 0n, data: "0xdeadbeef" };
    expect(refused(op([call]))).toMatch(/not something the relayer pays for/);
  });

  it("refuses a call with data and value to a stranger (a contract call dressed as a transfer)", () => {
    refused(op([{ target: STRANGER, value: 1n, data: "0xdeadbeef" }]));
  });

  it("refuses approving QUSDC to anyone but the checkout", () => {
    const approve: Call = {
      target: ctx.qusdc,
      value: 0n,
      data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [STRANGER, 1n] }),
    };
    refused(op([approve]));
  });

  it("refuses unknown checkout functions and a zero-value payment", () => {
    refused(op([{ target: ctx.checkout, value: 0n, data: "0x12345678" }]));
    refused(op([payNative(0n)]));
  });

  it("refuses changing another account's keys or upgrading the account", () => {
    const addElsewhere: Call = {
      target: STRANGER,
      value: 0n,
      data: encodeFunctionData({ abi: walletAbi, functionName: "addOwnerAddress", args: [STRANGER] }),
    };
    refused(op([addElsewhere]));
    refused(op([{ target: SENDER, value: 0n, data: "0x4f1ef286" }])); // upgradeToAndCall
  });

  it("refuses one bad call hidden in a batch of good ones", () => {
    refused(op([payNative(), { target: STRANGER, value: 0n, data: "0xdeadbeef" }]));
  });

  it("refuses call data that is not a wallet execute", () => {
    expect(refused(op([payNative()], { callData: "0xdeadbeef" }))).toMatch(/only be asked to execute/);
  });

  it("refuses more calls than the limit", () => {
    refused(op(Array.from({ length: LIMITS.maxCalls + 1 }, () => payNative())));
  });

  it("refuses topping up the sponsor or factory by plain transfer", () => {
    refused(op([{ target: ctx.paymaster, value: 1n, data: "0x" }]));
  });
});

describe("relayer and escrow (R1)", () => {
  const open = (value: bigint): Call => ({
    target: ctx.escrow!,
    value,
    data: encodeFunctionData({ abi: escrowAbi, functionName: "open", args: [STRANGER, ZERO32, ZERO32, 0, 0, 2_000_000_000] }),
  });
  const settle = (name: "release" | "claim" | "cancel" | "refund" | "expire", value = 0n): Call => ({
    target: ctx.escrow!,
    value,
    data: encodeFunctionData({ abi: escrowAbi, functionName: name, args: [1n] }),
  });
  it("pays for opening a deal with money in it", () => {
    expect(checkOperation(op([open(parseEther("1"))]), ctx)).toEqual({ ok: true, kinds: ["escrow-open"] });
  });
  it("pays for settling a deal", () => {
    for (const n of ["release", "claim", "cancel", "refund", "expire"] as const) expect(checkOperation(op([settle(n)]), ctx).ok).toBe(true);
  });
  it("refuses an empty deal, money sent with a settlement, and unknown escrow calls", () => {
    refused(op([open(0n)]));
    refused(op([settle("release", 1n)]));
    refused(op([{ target: ctx.escrow!, value: 0n, data: "0x12345678" }]));
    refused(op([{ target: ctx.escrow!, value: 1n, data: "0x" }]));
  });
});

describe("relayer and campaigns (R1)", () => {
  const call = (data: Hex, value = 0n): Call => ({ target: ctx.campaigns!, value, data });
  const pledge = (value: bigint) => call(encodeFunctionData({ abi: campaignsAbi, functionName: "pledge", args: [1n] }), value);
  const free = {
    create: encodeFunctionData({ abi: campaignsAbi, functionName: "create", args: [parseEther("100"), 2_000_000_000, ZERO32] }),
    cancel: encodeFunctionData({ abi: campaignsAbi, functionName: "cancel", args: [1n] }),
    settle: encodeFunctionData({ abi: campaignsAbi, functionName: "settle", args: [1n, STRANGER] }),
    settleMany: encodeFunctionData({ abi: campaignsAbi, functionName: "settleMany", args: [1n, [STRANGER, SENDER]] }),
    refund: encodeFunctionData({ abi: campaignsAbi, functionName: "refund", args: [1n, STRANGER] }),
    withdraw: encodeFunctionData({ abi: campaignsAbi, functionName: "withdraw" }),
  };
  it("pays for a pledge with money in it", () => {
    expect(checkOperation(op([pledge(parseEther("5"))]), ctx)).toEqual({ ok: true, kinds: ["pledge"] });
  });
  it("pays for starting, cancelling, settling, refunding and collecting", () => {
    for (const data of Object.values(free)) expect(checkOperation(op([call(data)]), ctx)).toEqual({ ok: true, kinds: ["campaign"] });
  });
  it("refuses an empty pledge, money sent with any other call, and unknown calls", () => {
    refused(op([pledge(0n)]));
    for (const data of Object.values(free)) refused(op([call(data, 1n)]));
    refused(op([call("0x12345678")]));
    refused(op([call("0x", 1n)]));
  });
  it("refuses the same calls aimed at a contract that is not ours", () => {
    refused(op([{ target: STRANGER, value: 0n, data: free.settle }]));
    expect(checkOperation(op([call(free.create)]), { ...ctx, campaigns: undefined }).ok).toBe(false);
  });
});

describe("relayer and streams (R1)", () => {
  const call = (data: Hex, value = 0n): Call => ({ target: ctx.streams!, value, data });
  const open = (value: bigint) => call(encodeFunctionData({ abi: streamsAbi, functionName: "open", args: [STRANGER, 0, 2_000_000_000, ZERO32] }), value);
  const free = [
    encodeFunctionData({ abi: streamsAbi, functionName: "claim", args: [1n] }),
    encodeFunctionData({ abi: streamsAbi, functionName: "stop", args: [1n] }),
    encodeFunctionData({ abi: streamsAbi, functionName: "withdraw" }),
  ];
  it("pays for opening a stream with money in it", () => {
    expect(checkOperation(op([open(parseEther("5"))]), ctx)).toEqual({ ok: true, kinds: ["stream-open"] });
  });
  it("pays for claiming, stopping and collecting", () => {
    for (const data of free) expect(checkOperation(op([call(data)]), ctx)).toEqual({ ok: true, kinds: ["stream"] });
  });
  it("refuses an empty stream, money sent with any other call, unknown calls, and a contract that is not ours", () => {
    refused(op([open(0n)]));
    for (const data of free) refused(op([call(data, 1n)]));
    refused(op([call("0x12345678")]));
    refused(op([{ target: STRANGER, value: 0n, data: free[1] }]));
    expect(checkOperation(op([open(parseEther("5"))]), { ...ctx, streams: undefined }).ok).toBe(false);
  });
});

describe("relayer account creation (R1)", () => {
  const owner = ("0x" + "11".repeat(64)) as Hex;
  const init = (factory: Address, owners: Hex[], nonce = 0n) =>
    concatHex([factory, encodeFunctionData({ abi: factoryAbi, functionName: "createAccount", args: [owners, nonce] })]);

  it("accepts creation by the product's factory", () => {
    expect(checkOperation(op([payNative()], { initCode: init(ctx.factory, [owner]) }), ctx).ok).toBe(true);
  });
  it("refuses another factory", () => {
    expect(refused(op([payNative()], { initCode: init(STRANGER, [owner]) }))).toMatch(/factory/);
  });
  it("refuses odd owners, many owners or a non-zero account number", () => {
    refused(op([payNative()], { initCode: init(ctx.factory, ["0x1234"]) }));
    refused(op([payNative()], { initCode: init(ctx.factory, [owner, owner, owner]) }));
    refused(op([payNative()], { initCode: init(ctx.factory, [owner], 7n) }));
    refused(op([payNative()], { initCode: concatHex([ctx.factory, "0xdeadbeef"]) }));
  });
});

describe("relayer gas ceilings (R2)", () => {
  it("refuses gas above each ceiling", () => {
    refused(op([payNative()], { callGasLimit: LIMITS.maxCallGas + 1n }));
    refused(op([payNative()], { verificationGasLimit: LIMITS.maxVerificationGas + 1n }));
    refused(op([payNative()], { preVerificationGas: LIMITS.maxPreVerificationGas + 1n }));
  });
  it("refuses a gas price far above the chain's", () => {
    refused(op([payNative()], { maxFeePerGas: ctx.gasPrice * LIMITS.maxFeeMultiple + 1n }));
    refused(op([payNative()], { maxPriorityFeePerGas: 3_000_000_000n }));
  });
});

describe("relayer rate limits (R2)", () => {
  const zero = { senderHour: 0, senderDay: 0, ipHour: 0, allDay: 0 };
  it("allows normal use", () => expect(checkRate(zero).ok).toBe(true));
  it("stops at each limit", () => {
    expect(checkRate({ ...zero, senderHour: RATE.senderHour }).ok).toBe(false);
    expect(checkRate({ ...zero, senderDay: RATE.senderDay }).ok).toBe(false);
    expect(checkRate({ ...zero, ipHour: RATE.ipHour }).ok).toBe(false);
    expect(checkRate({ ...zero, allDay: RATE.allDay }).ok).toBe(false);
  });
});
