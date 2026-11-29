import { beforeAll, describe, expect, it } from "vitest";
import { type Address, type Hex, createTestClient, encodeFunctionData, http, parseEther, zeroAddress } from "viem";
import { SoftKey } from "../../test/softkey";
import { checkoutAbi, entryPointAbi, factoryAbi, receiptsAbi, zoneAbi } from "@/lib/abi";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, RPC_URLS, WALLET_PROXY_CODE } from "@/lib/config";
import {
  type Call,
  type UserOp,
  encodeCalls,
  encodePasskeySignature,
  gasLimits,
  initCodeFor,
  ownerBytes,
  userOpHash,
} from "@/lib/userop";
import { RelayError, send, sponsor } from "./relayer";

/**
 * The relayer against the local copy of QIE mainnet, with the product deployed by real transactions.
 * The chain there has the same P-256 check at 0x100 that QIE has.
 */
const test = createTestClient({ chain: qie, mode: "anvil", transport: http(RPC_URLS[0]) });
const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
const NAME = "anish";

let nameOwner: Address;

async function walletOf(k: SoftKey): Promise<Address> {
  return publicClient.readContract({ address: ADDR.factory, abi: factoryAbi, functionName: "getAddress", args: [[ownerBytes(k.publicKey)], 0n] });
}

const payCall = (value: bigint, payee: Address = nameOwner, name = NAME): Call => ({
  target: ADDR.checkout,
  value,
  data: encodeFunctionData({
    abi: checkoutAbi,
    functionName: "payNative",
    args: [{ name, payee, ref: ZERO32, memoHash: ZERO32, affiliate: zeroAddress }],
  }),
});

async function buildOp(k: SoftKey, calls: Call[]): Promise<UserOp> {
  const sender = await walletOf(k);
  const [code, nonce, gasPrice] = await Promise.all([
    publicClient.getCode({ address: sender }),
    publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "getNonce", args: [sender, 0n] }),
    publicClient.getGasPrice(),
  ]);
  const deployed = !!code && code !== "0x";
  return {
    sender,
    nonce,
    initCode: deployed ? "0x" : initCodeFor([ownerBytes(k.publicKey)]),
    callData: encodeCalls(calls),
    ...gasLimits(calls.length, !deployed),
    maxFeePerGas: gasPrice * 2n,
    maxPriorityFeePerGas: gasPrice,
    paymasterAndData: "0x",
    signature: "0x",
  };
}

async function sponsoredAndSigned(k: SoftKey, calls: Call[], ip = "test", flags = 0x05): Promise<UserOp> {
  const op = await buildOp(k, calls);
  op.paymasterAndData = (await sponsor(op, ip)).paymasterAndData;
  op.signature = encodePasskeySignature(0n, k.sign(userOpHash(op), flags));
  return op;
}

const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(RelayError);
    return (e as RelayError).message;
  }
  throw new Error("expected the relayer to refuse");
};

beforeAll(async () => {
  expect(await publicClient.getChainId()).toBe(1990);
  nameOwner = await publicClient.readContract({ address: ADDR.zone, abi: zoneAbi, functionName: "domainOwnerByName", args: [NAME, "qie"] });
  expect(nameOwner).not.toBe(zeroAddress);
});

describe("relayer on a fork of QIE mainnet", () => {
  it("our own hash of an operation equals the EntryPoint's", async () => {
    const op = await buildOp(new SoftKey(), [payCall(1n)]);
    const onChain = await publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "getUserOpHash", args: [op] });
    expect(userOpHash(op)).toBe(onChain);
  });

  it("first payment: creates the account, pays the name, and the user pays no gas", async () => {
    const k = new SoftKey();
    const wallet = await walletOf(k);
    await test.setBalance({ address: wallet, value: parseEther("10") });
    const ownerBefore = await publicClient.getBalance({ address: nameOwner });
    const relayerBefore = await publicClient.getBalance({ address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" });

    const r = await send(await sponsoredAndSigned(k, [payCall(parseEther("10"))]), "test");

    expect(r.success).toBe(true);
    expect(r.receiptIds).toHaveLength(1);
    expect((await publicClient.getBalance({ address: nameOwner })) - ownerBefore).toBe(parseEther("9.9"));
    expect(await publicClient.getBalance({ address: wallet })).toBe(0n);
    expect((await publicClient.getCode({ address: wallet }))?.toLowerCase()).toBe(WALLET_PROXY_CODE);
    const receipt = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "get", args: [BigInt(r.receiptIds[0])] });
    expect(receipt.payer).toBe(wallet);
    expect(receipt.payee).toBe(nameOwner);
    expect(receipt.source).toBe(ADDR.checkout);
    // the relayer was repaid by the sponsor's deposit, within a small margin
    const relayerAfter = await publicClient.getBalance({ address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" });
    expect(relayerAfter >= relayerBefore - parseEther("0.01")).toBe(true);
  });

  it("R1: refuses to sponsor a call to a contract outside the allow-list", async () => {
    const k = new SoftKey();
    const op = await buildOp(k, [{ target: ADDR.router, value: 0n, data: "0xdeadbeef" }]);
    expect(await refusal(sponsor(op, "test"))).toMatch(/not something the relayer pays for/);
  });

  it("R1: refuses a sender that is not one of the product's accounts", async () => {
    const k = new SoftKey();
    const op = await buildOp(k, [payCall(1n)]);
    op.initCode = "0x";
    op.sender = ADDR.router; // a real contract, but not an account made by the factory
    expect(await refusal(sponsor(op, "test"))).toMatch(/not an account of this product/);
  });

  it("R1: refuses account creation whose address does not match its keys", async () => {
    const k = new SoftKey();
    const op = await buildOp(k, [payCall(1n)]);
    op.sender = await walletOf(new SoftKey());
    expect(await refusal(sponsor(op, "test"))).toMatch(/does not match its keys/);
  });

  it("R6: an operation changed after the user signed is refused and no money moves", async () => {
    const k = new SoftKey();
    const wallet = await walletOf(k);
    await test.setBalance({ address: wallet, value: parseEther("10") });
    const op = await sponsoredAndSigned(k, [payCall(parseEther("1"))]);
    op.callData = encodeCalls([payCall(parseEther("9"))]);
    await refusal(send(op, "test"));
    expect(await publicClient.getBalance({ address: wallet })).toBe(parseEther("10"));
  });

  it("R6: a sponsorship cannot be moved to a different call", async () => {
    const k = new SoftKey();
    const wallet = await walletOf(k);
    await test.setBalance({ address: wallet, value: parseEther("10") });
    const op = await buildOp(k, [payCall(parseEther("1"))]);
    op.paymasterAndData = (await sponsor(op, "test")).paymasterAndData;
    op.callData = encodeCalls([{ target: nameOwner, value: parseEther("9"), data: "0x" }]);
    op.signature = encodePasskeySignature(0n, k.sign(userOpHash(op)));
    expect(await refusal(send(op, "test"))).toMatch(/AA34|signature/);
    expect(await publicClient.getBalance({ address: wallet })).toBe(parseEther("10"));
  });

  it("P1: a replayed operation is refused", async () => {
    const k = new SoftKey();
    await test.setBalance({ address: await walletOf(k), value: parseEther("10") });
    const op = await sponsoredAndSigned(k, [payCall(parseEther("1"))]);
    expect((await send(op, "test")).success).toBe(true);
    await refusal(send(op, "test"));
  });

  it("P2/P8: a signature from another key, or without face or fingerprint, is refused", async () => {
    const k = new SoftKey();
    await test.setBalance({ address: await walletOf(k), value: parseEther("10") });
    const other = await buildOp(k, [payCall(parseEther("1"))]);
    other.paymasterAndData = (await sponsor(other, "test")).paymasterAndData;
    other.signature = encodePasskeySignature(0n, new SoftKey().sign(userOpHash(other)));
    expect(await refusal(send(other, "test"))).toMatch(/AA24/);

    const presenceOnly = await sponsoredAndSigned(k, [payCall(parseEther("1"))], "test", 0x01);
    expect(await refusal(send(presenceOnly, "test"))).toMatch(/AA24/);
  });

  it("C1 through the relayer: paying a name that resolves to someone else fails and no money moves", async () => {
    const k = new SoftKey();
    const wallet = await walletOf(k);
    await test.setBalance({ address: wallet, value: parseEther("10") });
    const wrong = "0x00000000000000000000000000000000000000aa" as Address;
    const op = await sponsoredAndSigned(k, [payCall(parseEther("1"), wrong)]);
    const r = await send(op, "test");
    expect(r.success).toBe(false);
    expect(await publicClient.getBalance({ address: wallet })).toBe(parseEther("10"));
  });

  it("R2: stops sponsoring an account that reaches its hourly limit", async () => {
    const k = new SoftKey();
    const op = await buildOp(k, [payCall(1n)]);
    let stopped = "";
    for (let i = 0; i < 40 && !stopped; i++) {
      try {
        await sponsor(op, `rate-${i}`); // different connections, same account
      } catch (e) {
        stopped = (e as Error).message;
      }
    }
    expect(stopped).toMatch(/hourly limit/);
  });

  it("R4: works without a sponsor when the account pays its own gas", async () => {
    const k = new SoftKey();
    const wallet = await walletOf(k);
    await test.setBalance({ address: wallet, value: parseEther("10") });
    const op = await buildOp(k, [payCall(parseEther("1"))]);
    op.signature = encodePasskeySignature(0n, k.sign(userOpHash(op)));
    const r = await send(op, "test");
    expect(r.success).toBe(true);
    expect(await publicClient.getBalance({ address: wallet })).toBeLessThan(parseEther("9"));
  });
});
