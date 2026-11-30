import { type Address, createTestClient, createWalletClient, encodePacked, http, keccak256, parseAbi, parseEther } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { RPC, TESTNET, addPasskeyDevice, addTestWallet, chain, deployment, expect, pub, sendQie, test, testnetRegisterName, testnetTransferName, uniqueHandle } from "./helpers";

const zoneAbi = parseAbi([
  "function domainOwnerByName(string name, string tld) view returns (address)",
  "function domainExistsByName(string name, string tld) view returns (bool)",
  "function transferFrom(address from, address to, uint256 tokenId)",
]);
const receiptsAbi = parseAbi([
  "function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))",
]);
const receipt = (id: bigint) => pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "get", args: [id] });
const owner = (name: string) => pub.readContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "domainOwnerByName", args: [name, "qie"] });

/** Someone with QIE Wallet signs in with one readable approval, takes a page, and pays and is paid from their own wallet. */
test("QIE Wallet: sign in, claim a page, pay a name, be paid by a passkey user, sign back in", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  const w = await addTestWallet(context, generatePrivateKey());

  // 1. The start screen offers QIE Wallet by name, because this browser has it.
  await page.goto("/start");
  const button = page.getByRole("button", { name: "Continue with QIE Wallet" });
  await expect(button).toBeVisible();
  await shot("260-start-with-wallet");

  // 2. Saying no in the wallet signs nobody in and says so plainly.
  w.state.sayNo = true;
  await button.click();
  await expect(page.locator("p[role=alert]")).toHaveText("You said no in your wallet. Nothing happened.");
  expect((await (await page.request.get("/api/account/me")).json()).account).toBeNull();
  w.state.sayNo = false;

  // 3. One approval. What the wallet showed was a sentence about this site, not unreadable data.
  await button.click();
  await expect(page.getByRole("button", { name: "Claim this name" })).toBeVisible({ timeout: 20_000 });
  const shown = w.state.asked.filter((a) => a.method === "personal_sign").at(-1)!.text!;
  expect(shown).toContain(`${new URL(page.url()).host} wants you to sign in with your Ethereum account:`);
  expect(shown).toContain(w.address);
  expect(shown).toContain("Sign in to Tapname. This costs nothing and moves no money.");
  expect(shown).toContain(`Chain ID: ${chain.id}`);
  expect(w.state.asked.filter((a) => a.method === "eth_sendTransaction")).toHaveLength(0);
  const me = (await (await page.request.get("/api/account/me")).json()).account;
  expect(me.wallet).toBe(w.address);
  expect(me.kind).toBe("wallet");

  // 4. The account is the wallet's own address. Claiming a name needs no second key.
  const handle = uniqueHandle("qw");
  await page.getByLabel("Pick your name").fill(handle);
  await expect(page.getByText("free", { exact: true })).toBeVisible();
  await shot("261-wallet-pick-name");
  await page.getByRole("button", { name: "Claim this name" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // 5. Paying a real name. The wallet user confirms an ordinary payment to the checkout contract.
  await sendQie(w.address, "200");
  const payee = await owner("anish");
  const payeeBefore = await pub.getBalance({ address: payee });
  const mineBefore = await pub.getBalance({ address: w.address });
  await page.goto("/anish.qie");
  await page.getByRole("link", { name: "$3", exact: true }).click();
  await expect(page.getByRole("button", { name: /Confirm to pay \$3/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Smile to pay/ })).toHaveCount(0);
  // a wallet pays its own gas, so the screen must not promise that we do
  await expect(page.getByTestId("network-fee")).toHaveText("under 1 cent, from your wallet");
  await shot("262-wallet-pay");
  await page.getByRole("button", { name: /Confirm to pay \$3/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  // the wallet sent this payment and paid its network cost itself
  await expect(page.locator(".kv").filter({ hasText: "Network cost" })).toContainText("paid by the payer's wallet");
  await shot("263-wallet-paid");
  const id = BigInt(page.url().match(/\/r\/([0-9]+)/)![1]);
  const r = await receipt(id);
  expect(r.payer).toBe(w.address);
  expect(r.payee).toBe(payee);
  expect(r.source).toBe(deployment.checkout);
  expect(r.fee).toBe(r.amount / 100n);
  expect((await pub.getBalance({ address: payee })) - payeeBefore).toBe(r.amount - r.fee);
  const sent = w.state.asked.filter((a) => a.method === "eth_sendTransaction");
  expect(sent).toHaveLength(1);
  expect(sent[0].to!.toLowerCase()).toBe(deployment.checkout.toLowerCase());
  expect(sent[0].value).toBe(r.amount);
  // the wallet paid the amount and its own gas, and nothing else
  const spent = mineBefore - (await pub.getBalance({ address: w.address }));
  expect(spent).toBeGreaterThan(r.amount);
  expect(spent - r.amount).toBeLessThan(parseEther("0.01")); // "under 1 cent" on screen: far under, at any price near today's

  // 6. Saying no to a payment moves nothing.
  await page.goto("/anish.qie/pay?amount=300");
  w.state.sayNo = true;
  const before = await pub.getBalance({ address: w.address });
  await page.getByRole("button", { name: /Confirm to pay/ }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("You said no in your wallet. Nothing happened.");
  expect(await pub.getBalance({ address: w.address })).toBe(before);
  w.state.sayNo = false;

  // 7. A passkey user pays the wallet user's page. The money lands in the wallet itself, in that transaction.
  const c2 = await browser.newContext({ ...info.project.use });
  const fan = await c2.newPage();
  await addPasskeyDevice(c2, fan);
  await fan.goto(`/${handle}`);
  await fan.getByRole("link", { name: "$3", exact: true }).click();
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  await sendQie((await fan.getByTestId("address").textContent())!.trim() as Address, "100");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  const walletBefore = await pub.getBalance({ address: w.address });
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  const r2 = await receipt(BigInt(fan.url().match(/\/r\/([0-9]+)/)![1]));
  expect(r2.payee).toBe(w.address);
  expect((await pub.getBalance({ address: w.address })) - walletBefore).toBe(r2.amount - r2.fee);
  await c2.close();

  // 8. "Me" speaks about a wallet, not about passkeys, and has no passkey controls to get wrong.
  await page.goto("/app/keys");
  await expect(page.getByRole("heading", { name: "Your wallet" })).toBeVisible();
  await expect(page.getByTestId("wallet-address")).toContainText(w.address);
  await expect(page.getByRole("button", { name: /spare passkey/ })).toHaveCount(0);
  await shot("264-wallet-me");
  expect((await page.request.post("/api/account/credentials", { data: { credentialId: "x".repeat(20), x: "0x1", y: "0x2", label: "sneaky" } })).status()).toBe(409);

  // 9. Sign out, and back in with the same button. The page is still theirs.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/app");
  await page.getByRole("button", { name: "Sign in with QIE Wallet" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(handle) }).or(page.getByText(handle).first())).toBeVisible({ timeout: 20_000 });
  expect((await (await page.request.get("/api/account/me")).json()).account.page.handle).toBe(handle);
});

/** A visitor who has never been here pays straight from the pay screen with their wallet. */
test("QIE Wallet: a newcomer pays from the pay screen in one go", async ({ page, context, problems, shot }) => {
  void problems;
  test.setTimeout(180_000);
  const w = await addTestWallet(context, generatePrivateKey());
  await sendQie(w.address, "100");
  await page.goto("/anish.qie/pay?amount=300");
  await expect(page.getByRole("button", { name: "Pay with QIE Wallet" })).toBeVisible();
  await shot("265-pay-with-wallet");
  await page.getByRole("button", { name: "Pay with QIE Wallet" }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  const r = await receipt(BigInt(page.url().match(/\/r\/([0-9]+)/)![1]));
  expect(r.payer).toBe(w.address);
  expect(r.payee).toBe(await owner("anish"));
  // one sign-in sentence, then one payment: two wallet prompts in all
  expect(w.state.asked.map((a) => a.method)).toEqual(["personal_sign", "eth_sendTransaction"]);
});

test("QIE Wallet: the payment carries its own gas limit, and a wallet that cannot pay the network fee is stopped before it is asked", async ({ page, context, problems, shot }) => {
  void problems;
  test.setTimeout(180_000);
  const w = await addTestWallet(context, generatePrivateKey());
  await sendQie(w.address, "100");
  await page.goto("/anish.qie/pay?amount=300");
  await page.getByRole("button", { name: "Pay with QIE Wallet" }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  const tx = w.state.asked.find((a) => a.method === "eth_sendTransaction")!;
  expect(tx.gas, "the page tells the wallet how much gas the payment needs").toBeGreaterThan(21_000n);

  // a second wallet holding exactly the price and nothing for the fee
  const page2 = await context.newPage();
  await page2.goto("/anish.qie/pay?amount=300");
  const total = (await page2.getByTestId("total").textContent())!.replace(/[^0-9.]/g, "");
  await page2.close();
  const ctx2 = await context.browser()!.newContext({ viewport: { width: 412, height: 915 } });
  const w2 = await addTestWallet(ctx2, generatePrivateKey());
  await sendQie(w2.address, total);
  const p2 = await ctx2.newPage();
  await p2.goto("/anish.qie/pay?amount=300");
  await p2.getByRole("button", { name: "Pay with QIE Wallet" }).click();
  const alert = p2.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
  await expect(alert).toContainText(/network fee/, { timeout: 60_000 });
  await expect(alert).toContainText(/Nothing was sent|not hold enough/);
  expect(w2.state.asked.filter((a) => a.method === "eth_sendTransaction"), "the wallet is never asked to send a payment that would fail").toHaveLength(0);
  await shot("266-wallet-cannot-pay-fee");
  await ctx2.close();
});

/** A wallet that holds a `.qie` name puts its page at that name; a wallet that does not is refused. */
test("QIE Wallet: a wallet that owns a .qie name claims its page there, and nobody else can", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 409/);
  test.setTimeout(200_000);
  const w = await addTestWallet(context, generatePrivateKey());

  // The name: fresh in the stand-in registry on testnet; on the local copy, a real mainnet name moved to the
  // wallet by acting as its holder.
  let name = `qw${Date.now().toString(36)}`;
  if (TESTNET) {
    await testnetRegisterName(name);
    await testnetTransferName(name, w.address);
  } else {
    const holder = await owner("anish");
    const free: string[] = [];
    for (const n of ["testyu", "testqwe", "testqa80", "test435", "test007", "testansih"]) {
      const exists = await pub.readContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "domainExistsByName", args: [n, "qie"] });
      if (exists && (await owner(n)).toLowerCase() === holder.toLowerCase()) free.push(n);
    }
    test.skip(free.length === 0, "every fixture name was already moved on this copy of the chain; restart it to run again");
    name = free[0];
    const anvil = createTestClient({ chain, mode: "anvil", transport: http(RPC) });
    await anvil.impersonateAccount({ address: holder });
    await anvil.setBalance({ address: holder, value: (await pub.getBalance({ address: holder })) + parseEther("1") });
    const asHolder = createWalletClient({ chain, transport: http(RPC), account: holder });
    const hash = await asHolder.writeContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "transferFrom", args: [holder, w.address, BigInt(keccak256(encodePacked(["string", "string"], ["qie", name])))] });
    await pub.waitForTransactionReceipt({ hash });
    await anvil.stopImpersonatingAccount({ address: holder });
  }
  expect((await owner(name)).toLowerCase()).toBe(w.address.toLowerCase());

  // Another wallet tries the name first and is told it belongs to someone else.
  const c2 = await browser.newContext({ ...info.project.use });
  const other = await c2.newPage();
  await addTestWallet(c2, generatePrivateKey());
  await other.goto("/start");
  await other.getByRole("button", { name: "Continue with QIE Wallet" }).click();
  await expect(other.getByRole("button", { name: "Claim this name" })).toBeVisible({ timeout: 20_000 });
  await other.getByLabel("Pick your name").fill(name);
  await expect(other.getByText(`${name}.qie is a real name owned by someone else.`)).toBeVisible();
  await expect(other.getByRole("button", { name: "Claim this name" })).toBeDisabled();
  expect((await other.request.post("/api/pages", { data: { handle: name } })).status()).toBe(409);
  await c2.close();

  // The owner signs in with the wallet and is told the page will carry the real-name mark.
  await page.goto("/start");
  await page.getByRole("button", { name: "Continue with QIE Wallet" }).click();
  await expect(page.getByRole("button", { name: "Claim this name" })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Pick your name").fill(name);
  await expect(page.getByText(`You own ${name}.qie, so your page will carry the real-name mark.`)).toBeVisible();
  await shot("266-wallet-owns-name");
  await page.getByRole("button", { name: "Claim this name" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.goto(`/${name}.qie`);
  await expect(page.getByText(`${name}.qie · real name`)).toBeVisible();
  await shot("267-wallet-real-name-page");
});
