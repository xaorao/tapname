import { type Address, createWalletClient, http, parseAbi, parseEther } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { RPC, addPasskeyDevice, chain, deployment, expect, pub, sendQie, test } from "./helpers";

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

/** Dollars received can be seen and spent: the money tab counts them, and Send pays a name or an address in them. */
test("dollars held: the money tab shows them, Send pays a name in dollars and sends everything to an address", async ({ page, context, problems, shot }) => {
  void problems;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await giveQusdc(wallet, 2_000_000n); // $2.00
  await sendQie(wallet, "1");

  // the money tab counts the dollars
  await page.goto("/app/money");
  await expect(page.getByTestId("balance-parts")).toContainText("$2.00 in dollars (QUSDC)", { timeout: 30_000 });
  await shot("money-with-dollars");

  // pay a name $1 in dollars: the owner gets $0.99, the fee is 1%, the checkout keeps nothing
  const owner = (await (await page.request.get("/api/resolve?to=anish.qie")).json()).payee as Address;
  const ownerBefore = await qusdcOf(owner);
  await page.goto("/send");
  await page.locator("#to").fill("anish.qie");
  await expect(page.getByText(/a real name on the QIE chain/)).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("send-qusdc").click();
  await page.getByRole("button", { name: "1", exact: true }).click();
  await expect(page.getByText("$1.00 in QUSDC · they get $0.99 after the 1% fee")).toBeVisible();
  await shot("send-dollars-to-name");
  await page.getByRole("button", { name: /pay \$1/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  const r = await receipt(page.url());
  expect(r.token).toBe(deployment.qusdc);
  expect(r.amount).toBe(1_000_000n);
  expect(r.fee).toBe(10_000n);
  expect((await qusdcOf(owner)) - ownerBefore).toBe(990_000n);
  expect(await qusdcOf(deployment.checkout as Address)).toBe(0n);

  // send every last dollar to an address
  const to = privateKeyToAccount(generatePrivateKey()).address;
  await page.goto("/send");
  await page.locator("#to").fill(to);
  await expect(page.getByText(/A plain address/)).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("send-qusdc").click();
  await page.getByRole("button", { name: "Send everything" }).click();
  await expect(page.getByTestId("amount")).toHaveText("$1.00");
  await page.getByRole("button", { name: /pay \$1\.00/ }).click();
  await expect.poll(() => qusdcOf(wallet), { timeout: 90_000 }).toBe(0n);
  expect(await qusdcOf(to)).toBe(1_000_000n);
});
