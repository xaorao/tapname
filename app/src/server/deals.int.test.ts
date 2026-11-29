import { describe, expect, it } from "vitest";
import { type Hex, createWalletClient, http, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { escrowAbi } from "@/lib/abi";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, RPC_URLS } from "@/lib/config";
import { keepDeals } from "./deals";
import { dealRow, syncReceipts } from "./indexer";

/**
 * Deals the clock has decided are settled by the server without anyone pressing anything: past the release time
 * the seller is paid, past the expiry the buyer is refunded. The server can do nothing else with them.
 */
const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
// an Anvil test account on the local copy of mainnet; it holds nothing real
const buyer = createWalletClient({ chain: qie, transport: http(RPC_URLS[0]), account: privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba") });
const seller = privateKeyToAccount(generatePrivateKey()).address;

const open = async (releaseAt: number, expiresAt: number) => {
  const hash = await buyer.writeContract({ address: ADDR.escrow, abi: escrowAbi, functionName: "open", args: [seller, ZERO32, ZERO32, 0, releaseAt, expiresAt], value: parseEther("1") });
  await publicClient.waitForTransactionReceipt({ hash });
  return Number(await publicClient.readContract({ address: ADDR.escrow, abi: escrowAbi, functionName: "count" }));
};
const chainNow = async () => Number((await publicClient.getBlock()).timestamp);
const settle = async () => {
  await syncReceipts(0);
  await keepDeals();
  await syncReceipts(0);
};

describe("deals settle by themselves when the clock has decided", () => {
  it("pays the seller after the release time and refunds the buyer after the expiry, and touches nothing earlier", async () => {
    const t = await chainNow();
    const DAY = 86_400;
    const toSeller = await open(t + 20, t + 20 + 3 * DAY); // the seller can be paid from t+20
    const toBuyer = await open(0, t + 20); // only the buyer could release; expires at t+20
    const untouched = await open(t + 10 * DAY, t + 20 * DAY);

    await settle();
    expect(dealRow(toSeller)!.state).toBe("open");
    expect(dealRow(toBuyer)!.state).toBe("open");
    expect(await publicClient.getBalance({ address: seller })).toBe(0n);

    // wait for the clocks, on the chain and here
    while ((await chainNow()) < t + 22 || Date.now() / 1000 < t + 22) await new Promise((r) => setTimeout(r, 1000));
    const buyerBefore = await publicClient.getBalance({ address: buyer.account.address });
    await settle();

    expect(dealRow(toSeller)!.state).toBe("released");
    expect(await publicClient.getBalance({ address: seller })).toBe(parseEther("0.99"));
    expect(dealRow(toBuyer)!.state).toBe("refunded");
    expect((await publicClient.getBalance({ address: buyer.account.address })) - buyerBefore).toBe(parseEther("1"));
    expect(dealRow(untouched)!.state).toBe("open");
    // a second run finds nothing left to do
    await settle();
    expect(await publicClient.getBalance({ address: seller })).toBe(parseEther("0.99"));
  });
});
