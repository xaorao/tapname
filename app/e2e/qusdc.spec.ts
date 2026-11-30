import { toFunctionSelector, type Address, createWalletClient, http, parseAbi, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { RPC, TESTNET, addPasskeyDevice, chain, deployment, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const routerAbi = parseAbi(["function WETH() view returns (address)", "function swapETHForExactTokens(uint256 amountOut, address[] path, address to, uint256 deadline) payable returns (uint256[])"]);
const receiptsAbi = parseAbi(["function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))"]);
const qusdcOf = (a: Address) => pub.readContract({ address: deployment.qusdc as Address, abi: erc20, functionName: "balanceOf", args: [a] });
const receipt = (url: string) => pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "get", args: [BigInt(url.match(/\/r\/([0-9]+)/)![1])] });

/** Someone buys QUSDC for an address on QIE's own exchange, as a friend or an exchange would send it. */
async function giveQusdc(to: Address, units: bigint) {
  const friend = createWalletClient({ chain, transport: http(RPC), account: privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba") });
  const wqie = await pub.readContract({ address: deployment.router as Address, abi: routerAbi, functionName: "WETH" });
  const hash = await friend.writeContract({ address: deployment.router as Address, abi: routerAbi, functionName: "swapETHForExactTokens", args: [units, [wqie, deployment.qusdc as Address], to, BigInt(Math.floor(Date.now() / 1000) + 600)], value: parseEther("200"), gas: 300_000n });
  await pub.waitForTransactionReceipt({ hash });
}

test("dollars: a page paid in dollars gets exact QUSDC from a QIE payer; a QUSDC holder pays in QUSDC; over $20 goes in QIE", async ({ page, context, browser, problems }, info) => {
  void problems;
  test.skip(TESTNET, "uses the real exchange on the local copy of mainnet");
  test.setTimeout(300_000);

  // 1. a creator turns on "get paid in dollars"
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("usd");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const creator = (await (await page.request.get("/api/account/me")).json()).account.wallet as Address;
  await page.getByTestId("receive-qusdc").check();
  await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 15_000 });

  // 2. a fan with only QIE pays $3: the creator receives exactly $2.97 in QUSDC, and the fan pays QIE
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  await fan.goto(`/${handle}/pay?amount=300`);
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  const fanWallet = (await fan.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(fanWallet, "100");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  // the exchange is slow to answer: paying is held until it does, so the payment cannot slip out in QIE
  const quoteSel = toFunctionSelector("swapQuote(uint256)").slice(2);
  let release!: () => void;
  const answered = new Promise<void>((r) => (release = r));
  await fan.route(/127\.0\.0\.1:8545/, async (route) => {
    if ((route.request().postData() ?? "").includes(quoteSel)) await answered;
    await route.continue();
  });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await expect(fan.getByTestId("swap-note")).toContainText("Asking QIE's exchange");
  await expect(fan.getByRole("button", { name: /Smile to pay/ })).toBeDisabled();
  await expect(fan.getByTestId("total")).toHaveText("…");
  release();
  await fan.unroute(/127\.0\.0\.1:8545/);
  await expect(fan.getByTestId("pay-explainer")).toContainText("is paid in dollars: your QIE is changed into exactly $3.00 of QUSDC");
  await expect(fan.getByTestId("total")).toHaveText(/QIE$/);
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/300-pay-into-dollars.png`, fullPage: true });
  const creatorBefore = await qusdcOf(creator);
  const fanQieBefore = await pub.getBalance({ address: fanWallet });
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const r1 = await receipt(fan.url());
  expect(r1.token).toBe(deployment.qusdc);
  expect(r1.amount).toBe(3_000_000n);
  expect(r1.payer).toBe(fanWallet);
  expect((await qusdcOf(creator)) - creatorBefore).toBe(2_970_000n);
  expect(await qusdcOf(deployment.checkout as Address)).toBe(0n);
  expect(await pub.getBalance({ address: deployment.checkout as Address })).toBe(0n);
  // the fan paid only the swap (about 18 QIE for $3 at today's price), the spare came back, and no gas
  const spent = fanQieBefore - (await pub.getBalance({ address: fanWallet }));
  expect(spent).toBeGreaterThan(0n);
  expect(spent).toBeLessThan(parseEther("30"));
  await expect(fan.getByTestId("amount")).toContainText("3.00 QUSDC");

  // 3. over $20 the page is still paid, in QIE, and the screen says why
  await fan.goto(`/${handle}/pay?amount=2500`);
  await expect(fan.getByTestId("swap-note")).toContainText("over $20");
  await expect(fan.getByTestId("total")).toHaveText(/QIE$/);

  // 4. the fan now holds QUSDC, and pays a page that takes QIE in dollars instead, in one approval
  await giveQusdc(fanWallet, 5_000_000n);
  await fan.goto("/anish.qie/pay?amount=100");
  await fan.getByTestId("pay-qusdc").click();
  await expect(fan.getByTestId("total")).toHaveText("1.00 QUSDC");
  await expect(fan.getByTestId("pay-explainer")).toContainText("Paid in QUSDC");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/301-pay-with-qusdc.png`, fullPage: true });
  const fanUsdBefore = await qusdcOf(fanWallet);
  const qieBefore = await pub.getBalance({ address: fanWallet });
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const r2 = await receipt(fan.url());
  expect(r2.token).toBe(deployment.qusdc);
  expect(r2.amount).toBe(1_000_000n);
  expect(fanUsdBefore - (await qusdcOf(fanWallet))).toBe(1_000_000n);
  expect(await pub.getBalance({ address: fanWallet })).toBe(qieBefore); // the network fee was ours
  await fc.close();

  // 5. someone without QUSDC is not offered it
  await page.goto("/anish.qie/pay?amount=100");
  await expect(page.getByTestId("pay-qusdc")).toHaveCount(0);
});
