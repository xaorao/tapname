import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/** Paying several people at once: five payments in two approvals, each with its own receipt to the right person. */
test("batch payouts: a list is checked, paid in approvals of four, and every line gets a receipt", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(300_000);
  const claim = async (name: string) => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    const wallet = (await p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as string;
    await c.close();
    return wallet.toLowerCase();
  };
  const [a, b] = [uniqueHandle("pa"), uniqueHandle("pb")];
  const [walletA, walletB] = [await claim(a), await claim(b)];
  const plain = "0x00000000000000000000000000000000000B0b01";

  await addPasskeyDevice(context, page);
  const me = uniqueHandle("boss");
  await page.goto(`/start?name=${me}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const myWallet = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`;
  await sendQie(myWallet, "1000");

  await page.goto("/send");
  await page.getByRole("link", { name: "Pay several people at once" }).click();
  await page
    .getByLabel("One person per line: a name, then dollars")
    .fill([`${a} 5`, `${b}, $2.50`, "anish.qie 1", `${plain} 3`, "testqa.qie 0.75", "nobody-is-called-this 4", "oops", `${me} 2`].join("\n"));
  await page.getByRole("button", { name: "Check the list" }).click();
  await expect(page.getByTestId("payout")).toHaveCount(8);
  await expect(page.locator('[data-testid="payout"][data-state="ready"]')).toHaveCount(5);
  await expect(page.locator('[data-testid="payout"][data-state="bad"]')).toHaveCount(3);
  await expect(page.getByText("Nobody is called nobody-is-called-this.")).toBeVisible();
  await expect(page.getByText("Write a name, a space, then an amount.")).toBeVisible();
  await expect(page.getByText("That is you.")).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("$12.25");
  await expect(page.getByText("You will approve 2 times: four payments each.")).toBeVisible();
  await page.screenshot({ path: `e2e/shots/${info.project.name}/195-payouts.png`, fullPage: true });

  await page.getByRole("button", { name: "Smile to pay 5 people $12.25" }).click();
  await expect(page.getByText("All paid. Each line above links to its receipt.")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('[data-testid="payout"][data-state="paid"]')).toHaveCount(5);
  await page.screenshot({ path: `e2e/shots/${info.project.name}/196-payouts-paid.png`, fullPage: true });

  // each receipt is to the right person for the right amount, in the order of the list
  const ids = (await page.locator('[data-testid="payout"][data-state="paid"] a').allTextContents()).map((t) => Number(t.match(/No\. (\d+)/)![1]));
  expect(new Set(ids).size).toBe(5);
  // as the developer guide says: a 503 means "a moment behind", so ask again
  const fetchReceipt = async (id: number) => {
    for (let i = 0; i < 15; i++) {
      const res = await page.request.get(`/api/v1/receipts/${id}`);
      if (res.status() === 200) return (await res.json()).receipt as { payee: string; payer: string; usdCents: number };
      expect(res.status(), `receipt ${id}`).toBe(503);
      await page.waitForTimeout(2000);
    }
    throw new Error(`receipt ${id} was never read`);
  };
  const receipts = await Promise.all(ids.map(fetchReceipt));
  const anish = (await (await page.request.get("/api/v1/names/anish.qie")).json()).payee as string;
  const testqa = (await (await page.request.get("/api/v1/names/testqa.qie")).json()).payee as string;
  expect(receipts.map((r) => r.payee)).toEqual([walletA, walletB, anish.toLowerCase(), plain.toLowerCase(), testqa.toLowerCase()]);
  expect(receipts.map((r) => r.usdCents)).toEqual([500, 250, 100, 300, 75]);
  expect(receipts.every((r) => r.payer === myWallet.toLowerCase())).toBe(true);
  // a line opens its receipt
  await page.locator('[data-testid="payout"][data-state="paid"] a').first().click();
  await expect(page.getByRole("heading", { name: /Receipt No\./ })).toBeVisible();
});
