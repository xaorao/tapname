import { type Address, formatEther } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test } from "./helpers";

/** Money in and out shows on both people's Money tab, named, with the exact amounts the chain moved. */
test("activity: a payment and a plain send show for the payer and for the receiver", async ({ page, context, browser, problems }, info) => {
  void problems;
  test.setTimeout(300_000);
  const newcomer = async (p: typeof page) => {
    await p.goto("/anish.qie/pay");
    await p.getByRole("button", { name: "$1", exact: true }).click();
    await p.getByRole("button", { name: /Smile to pay/ }).click();
    await expect(p).toHaveURL(/\/add-money/, { timeout: 60_000 });
    return (await p.getByTestId("address").textContent())!.trim() as Address;
  };
  await addPasskeyDevice(context, page);
  const a = await newcomer(page);
  await sendQie(a, "40");
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });

  const bc = await browser.newContext({ ...info.project.use });
  const b = await bc.newPage();
  await addPasskeyDevice(bc, b);
  const bWallet = await newcomer(b);

  // A sends B a dollar by address
  const before = await pub.getBalance({ address: bWallet });
  await page.goto("/send");
  await page.locator("#to").fill(bWallet);
  await expect(page.getByText(/A plain address/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("button", { name: /pay \$/ }).click();
  await expect.poll(() => pub.getBalance({ address: bWallet }), { timeout: 90_000 }).not.toBe(before);
  const got = (await pub.getBalance({ address: bWallet })) - before;
  const shown = (wei: bigint) => new RegExp(`${Number(formatEther(wei)).toFixed(2).replace(".", "\\.")}\\d* QIE`);

  // B sees who it came from and exactly how much, without reloading
  await b.goto("/app/money");
  const bRow = b.getByTestId("activity-row").filter({ hasText: new RegExp(`From ${a.slice(0, 6)}`, "i") });
  await expect(bRow).toHaveCount(1, { timeout: 30_000 });
  await expect(bRow).toHaveAttribute("data-direction", "in");
  await expect(bRow.getByTestId("activity-amount")).toHaveText(new RegExp(`^\\+${shown(got).source}`));

  // A sees the send and the payment, newest first
  await page.goto("/app/activity");
  const rows = page.getByTestId("activity-row");
  await expect(rows.first()).toContainText(new RegExp(`Sent to ${bWallet.slice(0, 6)}`, "i"), { timeout: 30_000 });
  await expect(rows.first()).toHaveAttribute("data-direction", "out");
  await expect(rows.filter({ hasText: "Paid anish" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Paid anish" })).toHaveAttribute("href", /^\/r\/\d+$/);
  await page.screenshot({ path: `e2e/shots/${info.project.name}/300-activity.png`, fullPage: true });

  // a stranger cannot read anyone's activity
  const sc = await browser.newContext({ ...info.project.use });
  const s = await sc.newPage();
  await s.goto("/");
  expect(await s.evaluate(async () => (await fetch("/api/activity")).status)).toBe(401);
  await bc.close();
  await sc.close();
});
