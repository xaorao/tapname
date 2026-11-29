import { type Address, parseAbi } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, deployment } from "./helpers";

const zoneAbi = parseAbi(["function domainOwnerByName(string name, string tld) view returns (address)"]);
const receiptsAbi = parseAbi([
  "function count() view returns (uint256)",
  "function get(uint256 id) view returns ((address source, address payer, address payee, address token, uint128 amount, uint128 fee, uint64 time, bytes32 ref))",
]);

/**
 * The hero journey: a stranger with no account opens a real `.qie` name, pays it with a passkey,
 * and the owner is paid on the chain in that same transaction.
 */
test("a newcomer pays a real .qie name with a passkey and no gas", async ({ page, context, problems, shot }) => {
  void problems;
  await addPasskeyDevice(context, page);
  const owner = await pub.readContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "domainOwnerByName", args: ["anish", "qie"] });
  const ownerBefore = await pub.getBalance({ address: owner });
  const countBefore = await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "count" });

  // 1. The name's page: looked up on the chain, payable although its owner never joined.
  await page.goto("/anish.qie");
  await expect(page.getByRole("heading", { name: "anish.qie", exact: true })).toBeVisible();
  await expect(page.getByText("anish.qie · real name")).toBeVisible();
  await shot("01-name-page");

  // 2. Pick $3.
  await page.getByRole("link", { name: "$3", exact: true }).click();
  await expect(page).toHaveURL(/\/anish\.qie\/pay/);
  await expect(page.getByRole("button", { name: "$3", exact: true })).toHaveAttribute("aria-pressed", "true");
  const total = (await page.getByTestId("total").textContent())!;
  expect(total).toMatch(/^[0-9.,]+ QIE$/);
  await shot("02-pay");

  // 3. Smile to pay: the passkey is made, and because the new account is empty we land on "Fill your pocket".
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/);
  await expect(page.getByTestId("pocket")).toContainText("You need");
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  expect(wallet).toMatch(/^0x[0-9a-fA-F]{40}$/);
  expect(await pub.getCode({ address: wallet })).toBeUndefined(); // the account does not exist on the chain yet
  await shot("03-add-money-empty");

  // 4. A friend sends QIE to the address. The screen notices on its own.
  await sendQie(wallet, "100");
  const funded = await pub.getBalance({ address: wallet });
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await shot("04-add-money-arrived");
  await page.getByRole("link", { name: "Back to pay" }).click();

  // 5. Pay. One approval; the relayer pays the gas.
  await expect(page).toHaveURL(/\/anish\.qie\/pay/);
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/r\/[0-9]+\?new=1/);
  await shot("05-paid");

  // 6. The truth is on the chain, not on our screen.
  const id = BigInt(page.url().match(/\/r\/([0-9]+)/)![1]);
  expect(id).toBe(countBefore + 1n);
  const r = await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "get", args: [id] });
  expect(r.payer).toBe(wallet);
  expect(r.payee).toBe(owner);
  expect(r.source).toBe(deployment.checkout);
  expect(r.fee).toBe(r.amount / 100n);
  expect((await pub.getBalance({ address: owner })) - ownerBefore).toBe(r.amount - r.fee);
  // the payer's account now exists, and paid exactly the amount: no gas left their pocket
  expect(await pub.getCode({ address: wallet })).toBeTruthy();
  expect(await pub.getBalance({ address: wallet })).toBe(funded - r.amount);

  // 7. The receipt page, opened fresh, shows the same thing with a link to check it.
  await page.goto(`/r/${id}`);
  await expect(page.getByTestId("payee")).toHaveText("anish.qie");
  await expect(page.getByRole("link", { name: "Visit anish.qie" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Check it yourself/ })).toHaveAttribute("href", /\/tx\/0x[0-9a-f]{64}$/);
  await shot("06-receipt");
});
