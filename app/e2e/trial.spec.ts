import { type Address, parseAbi } from "viem";
import { addPasskeyDevice, deployment, expect, pub, test, TESTNET } from "./helpers";

const receiptsAbi = parseAbi(["function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))"]);

/** A newcomer with nothing pays $1 using the trial money: face only, no wallet, no exchange, no friend. */
test("trial: a newcomer takes the trial money once and pays with it; a second grant is refused", async ({ page, context, problems, expected, shot }) => {
  void problems;
  expected.push(/status of 409/);
  test.skip(TESTNET, "the testnet server has no float");
  test.setTimeout(180_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay?amount=100");
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/);
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await expect(page.getByTestId("trial")).toBeVisible();
  await shot("290-trial-offer");
  await page.getByRole("button", { name: /Give me \$1\.10 to try it/ }).click();
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await expect(page.getByTestId("trial")).toHaveCount(0);
  await shot("291-trial-arrived");
  await page.getByRole("link", { name: "Back to pay" }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const r = await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "get", args: [BigInt(page.url().match(/\/r\/([0-9]+)/)![1])] });
  expect(r.payer).toBe(wallet);
  // the same account cannot be given it twice, whatever it asks
  const again = await page.request.post("/api/try");
  expect(again.status()).toBe(409);
  expect((await again.json()).error).toContain("this account has had its trial money");
  // and someone not signed in gets nothing
  const stranger = await page.context().browser()!.newContext();
  expect((await stranger.request.post(`${new URL(page.url()).origin}/api/try`)).status()).toBe(401);
  await stranger.close();
});
