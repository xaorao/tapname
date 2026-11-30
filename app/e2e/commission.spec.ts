import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle, deployment } from "./helpers";

/**
 * A commission in two steps. Both are paid in one approval and held apart. The seller is paid for the first only
 * when the buyer releases it after delivery; the second, which the seller declines, comes back whole.
 */
test("a commission in steps: each step is held on its own, released on delivery, or refunded", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(300_000);
  const escrow = deployment.escrow as Address;
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("artist");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const creator = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as Address;
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Commission/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Pet portrait");
  await page.getByLabel("Step 1 dollars").fill("4");
  await page.getByLabel("Step 1 dollars").blur();
  await page.getByLabel("Step 2 dollars").fill("6");
  await page.getByLabel("Step 2 dollars").blur();
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/250-commission-editor.png`, fullPage: true });

  // the buyer pays both steps in one approval
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/start?name=${uniqueHandle("client")}`);
  await buyer.getByRole("button", { name: "Claim it with Face ID" }).click();
  await buyer.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(buyer).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const buyerWallet = (await buyer.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as Address;
  await sendQie(buyerWallet, "300");
  await buyer.goto(`/${handle}`);
  await buyer.getByRole("link", { name: /Pet portrait/ }).click();
  await expect(buyer.getByText("Step 1, Sketch: $4.00, held on its own.")).toBeVisible();
  await expect(buyer.getByText("Step 2, Finished piece: $6.00, held on its own.")).toBeVisible();
  await buyer.getByLabel("What would you like made?").fill("My cat Mochi, sleeping in a box");
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/251-commission-pay.png`, fullPage: true });
  const heldBefore = await pub.getBalance({ address: escrow });
  const creatorBefore = await pub.getBalance({ address: creator });
  await buyer.getByRole("button", { name: "Smile to pay $10.00" }).click();
  await expect(buyer).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await expect(buyer.getByTestId("deal")).toHaveCount(2);
  await expect(buyer.getByTestId("deal").filter({ hasText: "step 1 of 2: Sketch" })).toHaveCount(1);
  await expect(buyer.getByTestId("deal").filter({ hasText: "step 2 of 2: Finished piece" })).toHaveCount(1);
  const held = (await pub.getBalance({ address: escrow })) - heldBefore;
  expect(held).toBeGreaterThan(0n);
  expect(await pub.getBalance({ address: creator })).toBe(creatorBefore); // nothing has reached the seller
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/252-commission-held.png`, fullPage: true });

  // the seller reads the brief, delivers step 1, and declines step 2
  await page.goto("/app/deals");
  await expect(page.getByTestId("deal")).toHaveCount(2);
  // the brief is on both steps, so the seller has it when doing the second
  await expect(page.getByTestId("deal").filter({ hasText: "My cat Mochi, sleeping in a box" })).toHaveCount(2);
  const step1 = page.getByTestId("deal").filter({ hasText: "step 1 of 2" });
  await step1.getByLabel("Your answer").fill("SKETCH-DELIVERED here is the sketch");
  await step1.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Sent. You are paid when they open it.")).toBeVisible();
  expect(await pub.getBalance({ address: creator })).toBe(creatorBefore); // delivering does not pay; releasing does

  // the buyer releases step 1 only: the seller gets $4 less 1%, step 2 stays held
  await buyer.reload();
  const mine1 = buyer.getByTestId("deal").filter({ hasText: "step 1 of 2" });
  await mine1.getByRole("button", { name: /Release \$4\.00 and read it/ }).click();
  await expect(mine1.getByTestId("answer")).toContainText("SKETCH-DELIVERED", { timeout: 60_000 });
  const paid = (await pub.getBalance({ address: creator })) - creatorBefore;
  expect(paid).toBeGreaterThan(0n);
  const stillHeld = (await pub.getBalance({ address: escrow })) - heldBefore;
  expect(stillHeld).toBeGreaterThan(0n);
  expect(stillHeld).toBeLessThan(held);
  expect(paid).toBe(held - stillHeld - (held - stillHeld) / 100n);

  // the seller declines step 2: every wei of it returns to the buyer
  const buyerBefore = await pub.getBalance({ address: buyerWallet });
  await page.reload();
  await page.getByTestId("deal").filter({ hasText: "step 2 of 2" }).getByRole("button", { name: "Decline and refund" }).click();
  await expect(page.getByTestId("deal").filter({ hasText: "step 2 of 2" })).toContainText("refunded", { timeout: 60_000 });
  expect((await pub.getBalance({ address: buyerWallet })) - buyerBefore).toBe(stillHeld);
  expect(await pub.getBalance({ address: escrow })).toBe(heldBefore);
  expect((await pub.getBalance({ address: creator })) - creatorBefore).toBe(paid); // the seller kept only step 1
  await bc.close();
});
