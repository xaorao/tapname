import { type Address, createPublicClient, createWalletClient, fallback, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import mainnet from "../src/lib/deployment-mainnet.json";
import { addPasskeyDevice, addTestWallet, expect, test } from "./helpers";

/**
 * One real payment on QIE MAINNET through the whole product: a newcomer with a passkey pays a page, the relayer
 * pays the gas, and the receipt is read back from the chain. It spends real QIE, so it only runs when asked:
 *   MAINNET_SMOKE=1 with the app served by script/mainnet-prod.sh and ../.secrets/mainnet.env loaded.
 * The payee is a throwaway wallet whose key we hold, and what it receives is sent back at the end.
 */
const LIVE = process.env.MAINNET_SMOKE === "1";
const chain = { id: 1990, name: "QIE", nativeCurrency: { name: "QIE", symbol: "QIE", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc1mainnet.qie.digital"] } } } as const;
const transport = fallback([1, 3, 5].map((n) => http(`https://rpc${n}mainnet.qie.digital`, { retryCount: 4, retryDelay: 800, timeout: 30_000 })));
const pub = createPublicClient({ chain, transport });
const receiptsAbi = parseAbi([
  "function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))",
]);

test("mainnet: a newcomer pays a page with a passkey, gas paid by the relayer", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.skip(!LIVE, "spends real QIE; set MAINNET_SMOKE=1 to run");
  test.setTimeout(300_000);
  const funder = createWalletClient({ chain, transport, account: privateKeyToAccount(process.env.MAINNET_DEPLOYER_KEY as `0x${string}`) });
  const payeeKey = process.env.MAINNET_SMOKE_KEY as `0x${string}`;
  const relayer = process.env.MAINNET_RELAYER_ADDRESS as Address;

  // The payee joins with a wallet (one signed sentence, no transaction) and takes a page.
  const c2 = await browser.newContext({ ...info.project.use });
  const p2 = await c2.newPage();
  const payee = await addTestWallet(c2, payeeKey);
  // The throwaway wallet keeps the page it made on an earlier run; a first run claims one.
  await p2.goto("/start");
  await p2.getByRole("button", { name: "Continue with QIE Wallet" }).click();
  const me = async () => (await (await p2.request.get("/api/account/me")).json()).account as { wallet: string; page: { handle: string } | null } | null;
  await expect.poll(async () => (await me())?.wallet, { timeout: 30_000 }).toBe(payee.address);
  let handle = (await me())!.page?.handle;
  if (!handle) {
    handle = `smoke${Date.now().toString(36)}`;
    await p2.getByLabel("Pick your name").fill(handle);
    await p2.getByRole("button", { name: "Claim this name" }).click();
    await expect(p2).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  }
  await c2.close();

  // The front page, a real name's page, and the proof page reading the real contracts.
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Claim it" })).toBeVisible();
  await shot("mainnet-home");
  await page.goto("/anish.qie");
  await expect(page.getByText("anish.qie · real name")).toBeVisible();
  await shot("mainnet-real-name");
  await page.goto("/proof");
  await expect(page.getByRole("link", { name: mainnet.checkout })).toBeVisible();
  await expect(page.getByTestId("fee")).toHaveText("1%");
  await expect(page.getByTestId("held")).toHaveText("0 QIE");
  await shot("mainnet-proof");

  // A newcomer pays $1 with a passkey.
  await addPasskeyDevice(context, page);
  await page.goto(`/${handle}`);
  await shot("mainnet-page");
  await page.getByRole("link", { name: "$1", exact: true }).click();
  await shot("mainnet-pay");
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 30_000 });
  const account = (await page.getByTestId("address").textContent())!.trim() as Address;
  const need = BigInt(new URL(page.url()).searchParams.get("need")!);
  expect(await pub.getCode({ address: account })).toBeUndefined();
  const fund = await funder.sendTransaction({ to: account, value: (need * 102n) / 100n, type: "legacy" });
  await pub.waitForTransactionReceipt({ hash: fund });
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 60_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();

  const payeeBefore = await pub.getBalance({ address: payee.address });
  const accountBefore = await pub.getBalance({ address: account });
  const relayerBefore = await pub.getBalance({ address: relayer });
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 120_000 });
  await shot("mainnet-paid");

  // The truth, from the chain.
  const id = BigInt(page.url().match(/\/r\/([0-9]+)/)![1]);
  const r = await pub.readContract({ address: mainnet.receipts as Address, abi: receiptsAbi, functionName: "get", args: [id] });
  expect(r.source).toBe(mainnet.checkout);
  expect(r.payer).toBe(account);
  expect(r.payee).toBe(payee.address);
  expect(r.fee).toBe(r.amount / 100n);
  expect((await pub.getBalance({ address: payee.address })) - payeeBefore).toBe(r.amount - r.fee);
  // the payer paid exactly the amount: the gas came from the relayer
  expect(accountBefore - (await pub.getBalance({ address: account }))).toBe(r.amount);
  expect(await pub.getBalance({ address: relayer })).toBeLessThan(relayerBefore);
  expect(await pub.getCode({ address: account })).toBeTruthy();
  expect(await pub.getBalance({ address: mainnet.checkout as Address })).toBe(0n);
  const href = await page.getByRole("link", { name: /Check it yourself/ }).getAttribute("href");
  console.log(`MAINNET RECEIPT ${id} ${href} payer ${account} payee ${payee.address} amount ${r.amount} fee ${r.fee}`);

  // Send the payee's money back where it came from.
  const back = createWalletClient({ chain, transport, account: privateKeyToAccount(payeeKey) });
  const gasPrice = await pub.getGasPrice();
  const bal = await pub.getBalance({ address: payee.address });
  const cost = 21_000n * gasPrice * 2n;
  if (bal > cost) await pub.waitForTransactionReceipt({ hash: await back.sendTransaction({ to: funder.account.address, value: bal - cost, gas: 21_000n, gasPrice: gasPrice * 2n, type: "legacy" }) });
});

/** Every public screen a visitor or judge can reach without an account, opened on the live site. Spends nothing. */
test("mainnet: public screens load clean and show real chain data", async ({ page, problems, shot, expected }) => {
  void problems;
  test.skip(!LIVE, "runs against the live site; set MAINNET_SMOKE=1");
  expected.push(/status of 404/);
  test.setTimeout(240_000);
  const screens: [string, string, RegExp | string][] = [
    ["/", "home", "Pay anyone"],
    ["/start", "start", "Pick your name"],
    ["/anish.qie", "real-name", "anish.qie · real name"],
    ["/anish.qie/pay?amount=300", "pay-real-name", /Smile to pay \$3\.00/],
    ["/proof", "proof", mainnet.checkout],
    ["/limits", "limits", "A real name mark means one thing"],
    ["/developers", "developers", /API|payments/i],
    ["/discover", "discover", /Discover/i],
    ["/send", "send", /Sign in|Pay/i],
    ["/app", "app-signed-out", "Been here before?"],
    ["/r/2", "receipt", "Receipt No. 2"],
    ["/this-page-does-not-exist-zz", "not-found", /not|find|here/i],
  ];
  for (const [path, name, text] of screens) {
    const res = await page.goto(path);
    expect(res!.status(), path).toBeLessThan(path.includes("does-not-exist") ? 405 : 400);
    await expect(page.getByText(text).first(), path).toBeVisible({ timeout: 30_000 });
    // nothing may spill sideways out of the screen
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} fits the width`).toBe(true);
    await shot(`live-${name}`);
  }
  // the front page says it is live, shows the chain's own count, and names no test account
  await page.goto("/");
  await expect(page.getByText("Live on QIE mainnet")).toBeVisible();
  const count = Number(await pub.readContract({ address: mainnet.receipts as Address, abi: parseAbi(["function count() view returns (uint256)"]), functionName: "count" }));
  expect(Number((await page.getByTestId("live-receipts").textContent())!.replace(/,/g, ""))).toBeLessThanOrEqual(count);
  await expect(page.getByTestId("live-held")).toHaveText("0 QIE");
  await expect(page.getByText(/smoke|working name/)).toHaveCount(0);
  // the proof page's three attacks on the live checkout are refused, two with the contract's own reason
  await page.goto("/proof");
  await expect(page.getByTestId("attempt-result")).toHaveText(["refused: PayeeChanged", "refused: OnlyRouter", "refused"]);
  // the demo page is a real page
  await page.goto("/momo");
  await expect(page.getByText("A demo page run by the Tapname team")).toBeVisible();
  await shot("live-demo-page");

  // the receipt on the live site agrees with the chain
  const r = await pub.readContract({ address: mainnet.receipts as Address, abi: receiptsAbi, functionName: "get", args: [2n] });
  const api = (await (await page.request.get("/api/v1/receipts/2")).json()).receipt;
  expect(api.payee).toBe(r.payee.toLowerCase());
  expect(BigInt(api.amount)).toBe(r.amount);
});

/** A judge's path on the live site: face only, trial money from the float, a real payment to the demo page. */
test("mainnet: a newcomer takes the trial money and pays the demo page with it", async ({ page, context, problems, shot }) => {
  void problems;
  test.skip(!LIVE, "spends real QIE from the float; set MAINNET_SMOKE=1 to run");
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  await page.goto("/momo/pay?amount=100");
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 30_000 });
  const account = (await page.getByTestId("address").textContent())!.trim() as Address;
  await expect(page.getByTestId("trial")).toBeVisible({ timeout: 30_000 });
  await shot("mainnet-trial-offer");
  await page.getByRole("button", { name: /Give me \$1\.10 to try it/ }).click();
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 90_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 120_000 });
  await shot("mainnet-trial-paid");
  const id = BigInt(page.url().match(/\/r\/([0-9]+)/)![1]);
  const r = await pub.readContract({ address: mainnet.receipts as Address, abi: receiptsAbi, functionName: "get", args: [id] });
  expect(r.payer).toBe(account);
  expect(r.payee).toBe(privateKeyToAccount(process.env.MAINNET_SMOKE_KEY as `0x${string}`).address);
  console.log(`MAINNET TRIAL RECEIPT ${id}`);
  // a second grant to the same account is refused
  expect((await page.request.post("/api/try")).status()).toBe(409);
});
