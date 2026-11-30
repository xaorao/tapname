import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/** A page moves to a new name: same account, same money and history; the old name stops answering and is free. */
test("changing a page's name: the page moves, the old name is free, and nothing else changes", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 40[49]/);
  test.setTimeout(240_000);
  await addPasskeyDevice(context, page);
  const first = uniqueHandle("old");
  await page.goto(`/start?name=${first}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const wallet = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);

  // a fan pays the page under its first name
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  await fan.goto(`/${first}/pay`);
  await fan.getByRole("button", { name: "$1", exact: true }).click();
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan).toHaveURL(/\/add-money/, { timeout: 60_000 });
  await sendQie((await fan.getByTestId("address").textContent())!.trim() as `0x${string}`, "50");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const receiptUrl = fan.url().replace(/\?.*$/, "");

  // the owner changes the name: taken and misleading names are refused, a free one works
  await page.goto("/app/keys");
  const input = page.getByTestId("rename-input");
  await input.fill("admin");
  await expect(page.getByTestId("rename-status")).toContainText("kept for the app itself");
  await expect(page.getByRole("button", { name: "Change", exact: true })).toBeDisabled();
  await input.fill("anish");
  await expect(page.getByTestId("rename-status")).toContainText(/already has|real name/);
  await input.fill(first);
  await expect(page.getByTestId("rename-status")).toContainText("already your page's name");
  const second = uniqueHandle("new");
  await input.fill(second);
  await expect(page.getByTestId("rename-status")).toContainText("is free");
  await shot("rename");
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await expect(page.getByText(`Your page is now ${second}.`)).toBeVisible({ timeout: 20_000 });

  // the page lives at the new name, for the same account; the old name is gone and free
  expect((await fan.goto(`/${second}`))!.status()).toBe(200);
  expect((await fan.goto(`/${first}`))!.status()).toBe(404);
  const free = await fan.evaluate(async (h) => (await (await fetch(`/api/pages?handle=${h}`)).json()).ok, first);
  expect(free).toBe(true);
  expect(await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)).toBe(wallet);
  // the payment made under the old name still belongs to the page, now shown under the new name
  await fan.goto(receiptUrl);
  await expect(fan.getByTestId("payee")).toHaveText(second);
  await page.goto("/app/money");
  await expect(page.getByText("1 payment ever")).toBeVisible({ timeout: 20_000 });
  await fc.close();
});
