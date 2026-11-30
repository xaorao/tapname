import { type Address, parseAbi, parseEther } from "viem";
import { addPasskeyDevice, deployment, expect, pub, sendQie, test } from "./helpers";

const RELAYER = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as Address; // the local relayer (Anvil test key)
const EP = parseAbi(["function balanceOf(address) view returns (uint256)", "function withdrawTo(address to, uint256 amount)", "function depositTo(address) payable"]);
const anvil = (method: string, params: unknown[]) => pub.request({ method: method as never, params: params as never });

async function readyToPay(page: import("@playwright/test").Page) {
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(wallet, "20");
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();
  return wallet;
}

/** When the money we keep for network fees runs out, a payment is refused in plain words and nothing moves. */
test("the relayer out of gas money: the payment is refused plainly, nothing moves, and it works once refilled", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/status of 50[0-9]/, /status of 4[0-9][0-9]/);
  test.setTimeout(240_000);
  await addPasskeyDevice(context, page);
  const wallet = await readyToPay(page);
  const had = await pub.getBalance({ address: RELAYER });
  const mine = await pub.getBalance({ address: wallet });
  await anvil("anvil_setBalance", [RELAYER, "0x0"]);
  try {
    await page.getByRole("button", { name: /Smile to pay/ }).click();
    const alert = page.locator("p[role=alert], div[role=alert].notice, .notice.bad").first();
    await expect(alert).toBeVisible({ timeout: 60_000 });
    const text = await alert.innerText();
    expect(text).not.toMatch(/insufficient funds|gas required|0x[0-9a-f]{40}|AA\d\d|execution reverted/i);
    expect(text).toMatch(/nothing (moved|was paid|happened)|no money moved/i);
    expect(await pub.getBalance({ address: wallet })).toBe(mine);
  } finally {
    await anvil("anvil_setBalance", [RELAYER, `0x${had.toString(16)}`]);
  }
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
});

test("the gas sponsor's deposit used up: the payment is refused plainly and nothing moves", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/status of 50[0-9]/, /status of 4[0-9][0-9]/);
  test.setTimeout(240_000);
  await addPasskeyDevice(context, page);
  const wallet = await readyToPay(page);
  const pm = deployment.paymaster as Address;
  const ep = deployment.entryPoint as Address;
  const deposit = await pub.readContract({ address: ep, abi: EP, functionName: "balanceOf", args: [pm] });
  const mine = await pub.getBalance({ address: wallet });
  // the sponsor's deposit is taken out by its owner, as if it had all been spent on gas
  const PM = parseAbi(["function owner() view returns (address)", "function withdrawTo(address to, uint256 amount)", "function deposit() payable"]);
  const owner = await pub.readContract({ address: pm, abi: PM, functionName: "owner" });
  await anvil("anvil_impersonateAccount", [owner]);
  await anvil("anvil_setBalance", [owner, `0x${(parseEther("1000") + deposit).toString(16)}`]);
  const { createWalletClient, http } = await import("viem");
  const asOwner = createWalletClient({ account: owner, chain: pub.chain, transport: http("http://127.0.0.1:8545") });
  const drained = await pub.waitForTransactionReceipt({ hash: await asOwner.writeContract({ address: pm, abi: PM, functionName: "withdrawTo", args: [owner, deposit], account: owner, chain: pub.chain }) });
  expect(drained.status).toBe("success");
  expect(await pub.readContract({ address: ep, abi: EP, functionName: "balanceOf", args: [pm] })).toBe(0n);
  try {
    await page.getByRole("button", { name: /Smile to pay/ }).click();
    const alert = page.locator("p[role=alert], div[role=alert].notice, .notice.bad").first();
    await expect(alert).toBeVisible({ timeout: 60_000 });
    const text = await alert.innerText();
    expect(text).not.toMatch(/AA\d\d|deposit too low|paymaster|execution reverted|0x[0-9a-f]{40}/i);
    expect(text).toMatch(/nothing (moved|was paid|happened)|no money moved/i);
    expect(await pub.getBalance({ address: wallet })).toBe(mine);
  } finally {
    await pub.waitForTransactionReceipt({ hash: await asOwner.writeContract({ address: pm, abi: PM, functionName: "deposit", value: deposit, account: owner, chain: pub.chain }) });
    await anvil("anvil_stopImpersonatingAccount", [owner]);
  }
  expect(await pub.readContract({ address: ep, abi: EP, functionName: "balanceOf", args: [pm] })).toBe(deposit);
});
