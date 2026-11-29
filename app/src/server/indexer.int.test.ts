import { beforeAll, describe, expect, it } from "vitest";
import { type Address, createWalletClient, http, parseAbi, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { checkoutAbi, receiptsAbi } from "@/lib/abi";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, RPC_URLS } from "@/lib/config";
import { db } from "./db";
import { receiptRow, resetIndex, syncReceipts, totalsOf } from "./indexer";

/** The indexed copy must be exactly what the chain says, must ignore foreign receipts, and must be rebuildable. */
const ZERO32 = ("0x" + "00".repeat(32)) as `0x${string}`;
const someone = createWalletClient({
  chain: qie,
  transport: http(RPC_URLS[0]),
  account: privateKeyToAccount("0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e"),
});
const payee = "0x00000000000000000000000000000000000d0e5a" as Address;

async function mined(hash: `0x${string}`) {
  await publicClient.waitForTransactionReceipt({ hash });
}

describe("receipt indexer", () => {
  let fakeId: bigint;
  let realId: bigint;

  beforeAll(async () => {
    // a real payment through the checkout
    await mined(
      await someone.writeContract({
        address: ADDR.checkout,
        abi: checkoutAbi,
        functionName: "payNative",
        args: [{ name: "", payee, ref: ZERO32, memoHash: ZERO32, affiliate: zeroAddress }],
        value: 10n ** 18n,
      }),
    );
    realId = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "count" });
    // a receipt written straight to the registry by someone who is not the checkout, claiming a huge payment
    await mined(
      await someone.writeContract({
        address: ADDR.receipts,
        abi: parseAbi(["function record(address payer, address payee, address token, uint256 amount, uint256 fee, bytes32 ref, bytes32 memoHash) returns (uint256)"]),
        functionName: "record",
        args: [someone.account.address, payee, zeroAddress, 10n ** 24n, 0n, ZERO32, ZERO32],
      }),
    );
    fakeId = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "count" });
    expect(fakeId).toBe(realId + 1n);
    await syncReceipts(0);
  });

  it("indexes a checkout payment exactly as the chain records it", async () => {
    const chain = await publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "get", args: [realId] });
    const row = receiptRow(Number(realId))!;
    expect(row).toBeTruthy();
    expect(row.payer).toBe(chain.payer.toLowerCase());
    expect(row.payee).toBe(payee.toLowerCase());
    expect(row.amount).toBe(chain.amount.toString());
    expect(row.fee).toBe(chain.fee.toString());
    expect(row.time).toBe(Number(chain.time));
    expect(row.tx_hash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("C11: ignores a receipt written by a contract the product does not trust", () => {
    expect(receiptRow(Number(fakeId))).toBeNull();
    expect(totalsOf(payee).payments).toBeGreaterThanOrEqual(1);
    // every stored receipt was written by one of the product's own contracts: the checkout, escrow, campaigns or streams
    const trusted = [ADDR.checkout, ADDR.escrow, ADDR.campaigns, ADDR.streams].map((x) => x.toLowerCase());
    const fake = db().prepare("SELECT COUNT(*) AS n FROM receipts WHERE source NOT IN (?, ?, ?, ?)").get(...trusted) as { n: number };
    expect(fake.n).toBe(0);
  });

  it("can be thrown away and rebuilt from the chain with the same rows", async () => {
    const before = db().prepare("SELECT id, payer, payee, amount, fee, tx_hash FROM receipts ORDER BY id").all();
    expect(before.length).toBeGreaterThan(0);
    resetIndex();
    expect(receiptRow(Number(realId))).toBeNull();
    await syncReceipts(0);
    const after = db().prepare("SELECT id, payer, payee, amount, fee, tx_hash FROM receipts ORDER BY id").all();
    expect(after).toEqual(before);
  });

  it("running it again changes nothing", async () => {
    const n = () => (db().prepare("SELECT COUNT(*) AS n FROM receipts").get() as { n: number }).n;
    const count = n();
    await syncReceipts(0);
    await syncReceipts(0);
    expect(n()).toBe(count);
  });
});
