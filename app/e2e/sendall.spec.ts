import { type Address } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { addPasskeyDevice, expect, pub, sendQie, test } from "./helpers";

/** Moving all of one's money out: the whole balance goes, to the wei, and nothing is left behind. */
test("send everything: the whole balance reaches an address and the account is left at exactly zero", async ({ page, context, problems, shot }) => {
  void problems;
  test.setTimeout(240_000);
  await addPasskeyDevice(context, page);
  // a newcomer's account, made by paying, then filled by a friend with an awkward amount
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(wallet, "3.141592653589793238");
  await expect(page.getByTestId("pocket")).toContainText(/3\.14/, { timeout: 30_000 });
  const to = privateKeyToAccount(generatePrivateKey()).address;
  const had = await pub.getBalance({ address: wallet });

  await page.goto("/send");
  await page.locator("#to").fill(to);
  await expect(page.getByText(/A plain address/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Send everything" }).click();
  await expect(page.getByRole("button", { name: "Sending everything" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("amount")).toContainText("$");
  await shot("send-everything");
  // typing an amount turns it back into an ordinary payment
  await page.getByRole("button", { name: "1", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send everything" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Send everything" }).click();
  await page.getByRole("button", { name: /pay \$/ }).click();
  await expect.poll(() => pub.getBalance({ address: wallet }), { timeout: 90_000 }).toBe(0n);
  expect(await pub.getBalance({ address: to })).toBe(had);
});
