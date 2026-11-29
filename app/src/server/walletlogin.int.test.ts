import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { isAddressEqual } from "viem";
import { zoneAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN } from "@/lib/config";
import { ownedNames } from "./names";
import { newChallenge } from "./session";
import { signInMessage, verifySignIn } from "./walletlogin";

/** Signing in with a wallet: only a fresh message, made for this site and this chain, signed by that wallet, works. */
const ORIGIN = "http://localhost:3210";
const req = (origin: string | null = ORIGIN) => new Request(`${ORIGIN}/api/account/wallet/login`, { headers: origin ? { origin } : {} });
const me = privateKeyToAccount(generatePrivateKey());
const thief = privateKeyToAccount(generatePrivateKey());

const custom = (over: Partial<Parameters<typeof createSiweMessage>[0]>) => {
  const now = new Date();
  return createSiweMessage({
    domain: "localhost:3210",
    address: me.address,
    statement: "Sign in to Tapname. This costs nothing and moves no money.",
    uri: ORIGIN,
    version: "1",
    chainId: CHAIN.id,
    nonce: newChallenge(),
    issuedAt: now,
    expirationTime: new Date(now.getTime() + 120_000),
    ...over,
  });
};

describe("wallet sign-in", () => {
  it("accepts a fresh message signed by the wallet it names, and says what is being signed", async () => {
    const message = signInMessage(req(), me.address);
    expect(message).toContain("localhost:3210 wants you to sign in with your Ethereum account:");
    expect(message).toContain("This costs nothing and moves no money.");
    expect(message).toContain(`Chain ID: ${CHAIN.id}`);
    expect(await verifySignIn(req(), message, await me.signMessage({ message }))).toBe(me.address);
  });

  it("refuses the same signed message a second time", async () => {
    const message = signInMessage(req(), me.address);
    const signature = await me.signMessage({ message });
    await verifySignIn(req(), message, signature);
    await expect(verifySignIn(req(), message, signature)).rejects.toThrow(/already used/);
  });

  it("refuses a signature by a different wallet, and spends the code so it cannot be tried again", async () => {
    const message = signInMessage(req(), me.address);
    await expect(verifySignIn(req(), message, await thief.signMessage({ message }))).rejects.toThrow(/not from this wallet/);
    await expect(verifySignIn(req(), message, await me.signMessage({ message }))).rejects.toThrow(/already used/);
  });

  it("refuses a message whose address was swapped after signing", async () => {
    const message = signInMessage(req(), thief.address);
    const signature = await thief.signMessage({ message });
    await expect(verifySignIn(req(), message.replace(thief.address, me.address), signature)).rejects.toThrow(/not from this wallet/);
  });

  it("refuses a message made for another site, even with a real code and a real signature", async () => {
    const message = custom({ domain: "evil.example", uri: "https://evil.example" });
    await expect(verifySignIn(req(), message, await me.signMessage({ message }))).rejects.toThrow(/another site/);
    const half = custom({ uri: "https://evil.example" });
    await expect(verifySignIn(req(), half, await me.signMessage({ message: half }))).rejects.toThrow(/another site/);
  });

  it("refuses a request that comes from another site", async () => {
    const message = signInMessage(req(), me.address);
    await expect(verifySignIn(req("https://evil.example"), message, await me.signMessage({ message }))).rejects.toThrow(/another site/);
    expect(() => signInMessage(req("https://evil.example"), me.address)).toThrow(/another site/);
  });

  it("refuses a message for another network", async () => {
    const message = custom({ chainId: 1 });
    await expect(verifySignIn(req(), message, await me.signMessage({ message }))).rejects.toThrow(/another network/);
  });

  it("refuses a message that has run out of time, or that claims a longer life than we give", async () => {
    const past = new Date(Date.now() - 300_000);
    const old = custom({ issuedAt: past, expirationTime: new Date(past.getTime() + 120_000) });
    await expect(verifySignIn(req(), old, await me.signMessage({ message: old }))).rejects.toThrow(/ran out of time/);
    const long = custom({ expirationTime: new Date(Date.now() + 365 * 86_400_000) });
    await expect(verifySignIn(req(), long, await me.signMessage({ message: long }))).rejects.toThrow(/could not be checked/);
    const future = custom({ issuedAt: new Date(Date.now() + 3_600_000), expirationTime: new Date(Date.now() + 3_700_000) });
    await expect(verifySignIn(req(), future, await me.signMessage({ message: future }))).rejects.toThrow(/ran out of time/);
  });

  it("refuses a code we never gave out", async () => {
    const message = custom({ nonce: "a".repeat(64) });
    await expect(verifySignIn(req(), message, await me.signMessage({ message }))).rejects.toThrow(/already used/);
  });

  it("refuses words that are not a sign-in message at all", async () => {
    const message = "Send all my money to the thief";
    await expect(verifySignIn(req(), message, await me.signMessage({ message }))).rejects.toThrow(/could not be checked/);
  });
});

describe("the names a wallet owns", () => {
  // anish.qie and testqa.qie are real names on mainnet, held by this address at the block the local copy starts from.
  const holder = "0xE63A7e2C9B068056916d02807A976d42d460C92f" as const;
  const suggest = (names: string[]) =>
    (async () => new Response(JSON.stringify({ status: "SUCCESS", data: { domains: names.map((domainName) => ({ domainName, domainType: "paid" })) } }))) as unknown as typeof fetch;

  it("keeps only the suggested names the chain says this wallet owns", async () => {
    const names = await ownedNames(holder, suggest(["anish.qie", "testqa.qie", "this-name-does-not-exist-zz.qie", "UPPER.qie", "notaqiename.eth"]));
    // testqa is handed to other accounts by the browser journeys, so ask the chain directly who holds it right now.
    const testqaOwner = await publicClient.readContract({ address: ADDR.zone, abi: zoneAbi, functionName: "domainOwnerByName", args: ["testqa", "qie"] });
    expect(names).toEqual(isAddressEqual(testqaOwner, holder) ? ["anish", "testqa"] : ["anish"]);
  });

  it("shows nothing to a wallet that owns none of the suggested names", async () => {
    expect(await ownedNames(me.address, suggest(["anish.qie", "testqa.qie"]))).toEqual([]);
  });

  it("shows nothing, and does not fail, when the name service is down or answers nonsense", async () => {
    expect(await ownedNames(holder, (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toEqual([]);
    expect(await ownedNames(holder, (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch)).toEqual([]);
    expect(await ownedNames(holder, (async () => new Response("<html>")) as unknown as typeof fetch)).toEqual([]);
  });
});
