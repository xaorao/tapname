import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** A returning browser that is signed out signs in with its passkey instead of making a second account. */
test("one account: a signed-out returning browser signs in, can still choose a new account, and is asked before one is made", async ({ page, context, problems, shot }) => {
  void problems;
  test.setTimeout(180_000);
  const { cdp, authenticatorId } = await addPasskeyDevice(context, page);
  const me = async () => (await (await page.request.get("/api/account/me")).json()).account as { wallet: string; credentialId: string; page: { handle: string } | null } | null;

  // 1. make an account with a page, then sign out
  const handle = uniqueHandle("once");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const first = (await me())!;
  await page.request.delete("/api/account/me");
  expect(await me()).toBeNull();

  // 2. signed out, the pay screen's main button signs back in to the same account; no second account is made
  await page.goto("/anish.qie/pay?amount=100");
  await expect(page.getByRole("button", { name: "Make a new account instead" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I already have an account" })).toHaveCount(0);
  await shot("297-returning-pay");
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 30_000 });
  expect((await me())!.wallet).toBe(first.wallet);

  await page.request.delete("/api/account/me");
  // 3. claiming another name while signed out signs in and goes to the existing page, not a second account
  await page.goto(`/start?name=${uniqueHandle("two")}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 30_000 });
  expect((await me())!.wallet).toBe(first.wallet);

  // 4. the person asks for a new account: one is made, and it is a different account
  await page.request.delete("/api/account/me");
  await page.goto("/anish.qie/pay?amount=100");
  await page.getByRole("button", { name: "Make a new account instead" }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 30_000 });
  const second = (await me())!;
  expect(second.wallet).not.toBe(first.wallet);

  // 5. this browser's passkeys are gone (deleted from the device): the first press says what happened and makes nothing;
  //    the second press makes a new account
  await page.request.delete("/api/account/me");
  await cdp.send("WebAuthn.clearCredentials", { authenticatorId });
  await page.goto("/anish.qie/pay?amount=100");
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.locator("p[role=alert]")).toContainText("To make a new account instead, press the same button again.");
  expect(await me()).toBeNull();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 30_000 });
  const third = (await me())!;
  expect([first.wallet, second.wallet]).not.toContain(third.wallet);
});
