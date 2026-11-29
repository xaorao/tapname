import { beforeAll, describe, expect, it } from "vitest";
import { type Address, type Hex, createTestClient, encodeFunctionData, http, parseEther, zeroAddress } from "viem";
import { SoftKey } from "../../test/softkey";
import { checkoutAbi, entryPointAbi, factoryAbi } from "@/lib/abi";
import { type ClubBlock, type PostBlock, tierRef } from "@/lib/blocks";
import { publicClient, qie } from "@/lib/chain";
import { ADDR, RPC_URLS } from "@/lib/config";
import { MONTH } from "@/lib/membership";
import { centsToWei, getPrice } from "@/lib/price";
import { type Call, type UserOp, encodeCalls, encodePasskeySignature, gasLimits, initCodeFor, ownerBytes, userOpHash } from "@/lib/userop";
import { canRead, membershipOf, membersOf, postBody, seatsTaken, setPostBody, startTrial } from "./clubs";
import { now } from "./db";
import { createPage, pageByWallet, updatePage } from "./pages";
import { send, sponsor } from "./relayer";

/** Membership is read from what was paid on the chain. Every shortcut into a members-only post must fail. */
const anvil = createTestClient({ chain: qie, mode: "anvil", transport: http(RPC_URLS[0]) });
const ZERO32 = ("0x" + "00".repeat(32)) as Hex;
const club: ClubBlock = {
  id: "club0001",
  type: "club",
  title: "Cat Club",
  body: "",
  hidden: false,
  trialDays: 7,
  tiers: [
    { id: "kitten", name: "Kitten", price: 300, perks: "", limit: 2 },
    { id: "bosscat", name: "Boss Cat", price: 800, perks: "", limit: 0 },
  ],
};
const forKittens: PostBlock = { id: "post0001", type: "post", title: "Sketches", preview: "", audience: "club0001:kitten", hidden: false };
const forBosses: PostBlock = { id: "post0002", type: "post", title: "Secret sticker", preview: "", audience: "club0001:bosscat", hidden: false };
const forAll: PostBlock = { id: "post0003", type: "post", title: "Hello", preview: "", audience: "", hidden: false };

const walletOf = (k: SoftKey) =>
  publicClient.readContract({ address: ADDR.factory, abi: factoryAbi, functionName: "getAddress", args: [[ownerBytes(k.publicKey)], 0n] });

async function pay(k: SoftKey, payee: Address, ref: Hex, value: bigint) {
  const sender = await walletOf(k);
  await anvil.setBalance({ address: sender, value: parseEther("900") });
  const calls: Call[] = [{ target: ADDR.checkout, value, data: encodeFunctionData({ abi: checkoutAbi, functionName: "payNative", args: [{ name: "", payee, ref, memoHash: ZERO32, affiliate: zeroAddress }] }) }];
  const [code, nonce, gasPrice] = await Promise.all([
    publicClient.getCode({ address: sender }),
    publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "getNonce", args: [sender, 0n] }),
    publicClient.getGasPrice(),
  ]);
  const deployed = !!code && code !== "0x";
  const op: UserOp = { sender, nonce, initCode: deployed ? "0x" : initCodeFor([ownerBytes(k.publicKey)]), callData: encodeCalls(calls), ...gasLimits(1, !deployed), maxFeePerGas: gasPrice * 2n, maxPriorityFeePerGas: gasPrice, paymasterAndData: "0x", signature: "0x" };
  op.paymasterAndData = (await sponsor(op, `club-${Math.random()}`)).paymasterAndData;
  op.signature = encodePasskeySignature(0n, k.sign(userOpHash(op)));
  expect((await send(op, "club")).success).toBe(true);
}

describe("club membership and members-only posts", () => {
  let owner: Address;
  let kitten: bigint;
  let boss: bigint;
  const page = () => pageByWallet(owner)!;

  beforeAll(async () => {
    owner = await walletOf(new SoftKey());
    await createPage(owner, `club${Date.now().toString(36)}`);
    updatePage(owner, { blocks: [club, forKittens, forBosses, forAll] });
    setPostBody(owner, forKittens.id, "kitten sketches");
    setPostBody(owner, forBosses.id, "boss secret");
    const p = await getPrice();
    kitten = centsToWei(300, p);
    boss = centsToWei(800, p);
  });

  it("a stranger and a signed-out visitor read only the public post", async () => {
    const stranger = await walletOf(new SoftKey());
    expect((await canRead(null, page(), forAll)).allowed).toBe(true);
    expect(await canRead(null, page(), forKittens)).toMatchObject({ allowed: false, why: "not-signed-in" });
    expect(await canRead(stranger, page(), forKittens)).toMatchObject({ allowed: false, why: "not-member" });
    expect((await canRead(owner, page(), forBosses)).allowed).toBe(true);
  });

  it("paying a month for the cheaper seat opens its posts for thirty days, and not the dearer seat's", async () => {
    const k = new SoftKey();
    const me = await walletOf(k);
    await pay(k, owner, tierRef(owner, club.id, "kitten"), kitten);
    const m = await membershipOf(me, owner, club);
    expect(m).toMatchObject({ tierId: "kitten", tierIndex: 0 });
    expect(Math.abs(m!.until - (now() + MONTH))).toBeLessThan(600);
    expect((await canRead(me, page(), forKittens)).allowed).toBe(true);
    expect(await canRead(me, page(), forBosses)).toMatchObject({ allowed: false, why: "seat-too-low" });
    // thirty-one days later the membership has run out
    expect(await membershipOf(me, owner, club, now() + 31 * 86400)).toBeNull();
    expect((await membersOf(owner)).some((x) => x.payer === me.toLowerCase())).toBe(true);
  });

  it("the dearer seat reads everything", async () => {
    const k = new SoftKey();
    const me = await walletOf(k);
    await pay(k, owner, tierRef(owner, club.id, "bosscat"), boss);
    expect((await canRead(me, page(), forKittens)).allowed).toBe(true);
    expect((await canRead(me, page(), forBosses)).allowed).toBe(true);
  });

  it("paying three months at once lasts ninety days", async () => {
    const k = new SoftKey();
    const me = await walletOf(k);
    await pay(k, owner, tierRef(owner, club.id, "kitten"), kitten * 3n);
    const m = await membershipOf(me, owner, club);
    expect(Math.abs(m!.until - (now() + 3 * MONTH))).toBeLessThan(600);
  });

  it("paying the cheap price for the dear seat does not buy the dear seat", async () => {
    const k = new SoftKey();
    const me = await walletOf(k);
    await pay(k, owner, tierRef(owner, club.id, "bosscat"), kitten);
    expect(await membershipOf(me, owner, club)).toBeNull();
    expect((await canRead(me, page(), forBosses)).allowed).toBe(false);
  });

  it("a sliver of the price, a payment to oneself, or a payment for another club buys nothing", async () => {
    const a = new SoftKey();
    await pay(a, owner, tierRef(owner, club.id, "kitten"), kitten / 50n);
    expect(await membershipOf(await walletOf(a), owner, club)).toBeNull();

    const b = new SoftKey();
    const self = await walletOf(b);
    await pay(b, self, tierRef(owner, club.id, "kitten"), kitten);
    expect(await membershipOf(self, owner, club)).toBeNull();

    const c = new SoftKey();
    await pay(c, owner, tierRef(owner, "otherclb", "kitten"), kitten);
    expect(await membershipOf(await walletOf(c), owner, club)).toBeNull();
  });

  it("if the club is deleted, its posts stay closed instead of opening to everyone", async () => {
    const stranger = await walletOf(new SoftKey());
    const without = { ...page(), blocks: page().blocks.filter((b) => b.type !== "club") };
    expect(await canRead(stranger, without, forKittens)).toMatchObject({ allowed: false, why: "club-gone" });
  });

  it("a free trial opens the cheapest seat once, for the days set, and not for someone who already paid", async () => {
    const newcomer = await walletOf(new SoftKey());
    const t = await startTrial(newcomer, owner, club);
    expect(t).toMatchObject({ tierId: "kitten", trial: true });
    expect((await canRead(newcomer, page(), forKittens)).allowed).toBe(true);
    expect((await canRead(newcomer, page(), forBosses)).allowed).toBe(false);
    expect(await membershipOf(newcomer, owner, club, now() + 8 * 86400)).toBeNull(); // it ends after seven days
    await expect(startTrial(newcomer, owner, club)).rejects.toThrow(/already had the free trial/);
    await expect(startTrial(owner, owner, club)).rejects.toThrow(/your own club/);

    const payer = new SoftKey();
    await pay(payer, owner, tierRef(owner, club.id, "kitten"), kitten);
    await expect(startTrial(await walletOf(payer), owner, club)).rejects.toThrow(/have not been members before/);
    await expect(startTrial(await walletOf(new SoftKey()), owner, { ...club, trialDays: 0 })).rejects.toThrow(/no free trial/);
  });

  it("counts the people in each seat, for its limit", async () => {
    const taken = await seatsTaken(owner, club);
    expect(taken.kitten).toBeGreaterThanOrEqual(2); // two or more paid for it in the tests above
    expect(taken.bosscat).toBeGreaterThanOrEqual(1);
  });

  it("a hidden club takes no new members but keeps its members' access", async () => {
    const k = new SoftKey();
    const me = await walletOf(k);
    await pay(k, owner, tierRef(owner, club.id, "bosscat"), boss);
    const hidden = { ...page(), blocks: page().blocks.map((b) => (b.type === "club" ? { ...b, hidden: true } : b)) };
    expect((await canRead(me, hidden, forBosses)).allowed).toBe(true);
  });

  it("only the owner writes a post's body", async () => {
    const other = await walletOf(new SoftKey());
    expect(() => setPostBody(other, forKittens.id, "hijack")).toThrow(/Save the post on your page first/);
    expect(postBody(owner, forKittens.id)).toBe("kitten sketches");
  });
});
