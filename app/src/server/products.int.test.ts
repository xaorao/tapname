import { beforeAll, describe, expect, it } from "vitest";
import { type Address, type Hex, createTestClient, encodeFunctionData, http, parseEther, zeroAddress } from "viem";
import { SoftKey } from "../../test/softkey";
import { checkoutAbi, entryPointAbi, factoryAbi } from "@/lib/abi";
import { type ProductBlock, blockRef } from "@/lib/blocks";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, RPC_URLS } from "@/lib/config";
import { centsToWei, getPrice } from "@/lib/price";
import { type Call, type UserOp, encodeCalls, encodePasskeySignature, gasLimits, initCodeFor, ownerBytes, userOpHash } from "@/lib/userop";
import { createPage, updatePage } from "./pages";
import { accessTo, deliverableOf, saveFile, setDeliverable } from "./products";
import { send, sponsor } from "./relayer";

/** Who may open a product. Every way of getting it without paying its owner the price must fail. */
const anvil = createTestClient({ chain: qie, mode: "anvil", transport: http(RPC_URLS[0]) });
const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
const product: ProductBlock = { id: "prod0001", type: "product", title: "Sleepy Cats", body: "", price: 400, gives: "text", flexible: false, detail: "", limit: 0, endsAt: "", bump: "", hidden: false };

const walletOf = (k: SoftKey) =>
  publicClient.readContract({ address: ADDR.factory, abi: factoryAbi, functionName: "getAddress", args: [[ownerBytes(k.publicKey)], 0n] });

async function act(k: SoftKey, calls: Call[]) {
  const sender = await walletOf(k);
  const [code, nonce, gasPrice] = await Promise.all([
    publicClient.getCode({ address: sender }),
    publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "getNonce", args: [sender, 0n] }),
    publicClient.getGasPrice(),
  ]);
  const deployed = !!code && code !== "0x";
  const op: UserOp = {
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
  op.paymasterAndData = (await sponsor(op, `prod-${Math.random()}`)).paymasterAndData;
  op.signature = encodePasskeySignature(0n, k.sign(userOpHash(op)));
  const r = await send(op, "prod");
  expect(r.success).toBe(true);
}

const pay = (payee: Address, ref: Hex, value: bigint): Call => ({
  target: ADDR.checkout,
  value,
  data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [{ name: "", payee, ref, memoHash: ZERO32, affiliate: zeroAddress }] }),
});

describe("who may open a product", () => {
  let owner: Address;
  let ref: Hex;
  let price: bigint;

  beforeAll(async () => {
    owner = await walletOf(new SoftKey());
    const handle = `shop${Date.now().toString(36)}`;
    await createPage(owner, handle);
    updatePage(owner, { blocks: [product] });
    await setDeliverable(owner, product.id, { kind: "text", secret: "the secret recipe" });
    ref = blockRef(owner, product.id);
    price = centsToWei(product.price, await getPrice());
  });

  const fund = async (k: SoftKey) => anvil.setBalance({ address: await walletOf(k), value: parseEther("500") });

  it("the owner can open it; a signed-out visitor and a stranger cannot", async () => {
    expect(await accessTo(owner, owner, product)).toMatchObject({ allowed: true, why: "owner" });
    expect(await accessTo(null, owner, product)).toMatchObject({ allowed: false, why: "not-signed-in" });
    expect(await accessTo(await walletOf(new SoftKey()), owner, product)).toMatchObject({ allowed: false, why: "not-bought" });
  });

  it("paying the full price opens it", async () => {
    const k = new SoftKey();
    await fund(k);
    await act(k, [pay(owner, ref, price)]);
    expect(await accessTo(await walletOf(k), owner, product)).toMatchObject({ allowed: true, why: "bought" });
  });

  it("paying a sliver of the price does not open it", async () => {
    const k = new SoftKey();
    await fund(k);
    await act(k, [pay(owner, ref, price / 100n)]);
    expect(await accessTo(await walletOf(k), owner, product)).toMatchObject({ allowed: false, why: "underpaid" });
  });

  it("paying yourself the full price with the product's reference does not open it", async () => {
    const k = new SoftKey();
    await fund(k);
    const self = await walletOf(k);
    await act(k, [pay(self, ref, price)]);
    expect(await accessTo(self, owner, product)).toMatchObject({ allowed: false, why: "not-bought" });
  });

  it("paying the owner the full price for a different product does not open this one", async () => {
    const k = new SoftKey();
    await fund(k);
    await act(k, [pay(owner, blockRef(owner, "other001"), price)]);
    expect(await accessTo(await walletOf(k), owner, product)).toMatchObject({ allowed: false, why: "not-bought" });
  });

  it("a full payment still counts after a later small one", async () => {
    const k = new SoftKey();
    await fund(k);
    await act(k, [pay(owner, ref, price)]);
    await act(k, [pay(owner, ref, price / 100n)]);
    expect(await accessTo(await walletOf(k), owner, product)).toMatchObject({ allowed: true, why: "bought" });
  });

  it("only the owner can attach something, and only their own file", async () => {
    const other = await walletOf(new SoftKey());
    await expect(setDeliverable(other, product.id, { kind: "text", secret: "hijack" })).rejects.toThrow(/Save the product on your page first/);
    const foreign = await saveFile(other, "x.txt", "text/plain", new TextEncoder().encode("not yours"));
    await expect(setDeliverable(owner, product.id, { kind: "file", fileId: foreign.id })).rejects.toThrow(/Upload the file first/);
    await expect(setDeliverable(owner, product.id, { kind: "link", secret: "javascript:alert(1)" })).rejects.toThrow(/http/);
    expect(deliverableOf(owner, product.id)?.secret).toBe("the secret recipe");
  });
});
