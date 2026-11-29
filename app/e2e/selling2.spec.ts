import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

type Page = import("@playwright/test").Page;

async function fundViaPay(p: Page) {
  await expect(p).toHaveURL(/\/add-money/);
  await sendQie((await p.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await p.getByRole("link", { name: "Back to pay" }).click();
}

/**
 * Licence keys (each buyer gets their own, and the shop closes when they run out), pay what you want with a floor,
 * the buyer's library, and the invoice.
 */
test("licence keys, pay what you want, the library and the invoice", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("keys");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a plugin sold with two licence keys, pay what you want from $3
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Brush plugin");
  await page.getByLabel("Price in dollars").fill("3");
  await page.getByLabel("Price in dollars").blur();
  await page.getByLabel("Let people pay more if they want (the price is the least)").check();
  await page.getByRole("radio", { name: "Licence keys" }).click();
  await page.getByLabel("Licence keys, one per line").fill("KEY-AAAA-1111\nKEY-BBBB-2222\nKEY-AAAA-1111");
  await page.getByRole("button", { name: "Add these keys" }).click();
  await expect(page.getByText("2 unused keys in stock.")).toBeVisible({ timeout: 30_000 }); // the repeated key is counted once
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("60-keys-editor");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "product").id);

  const buy = async (cents: string | null) => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    await p.goto(`/${handle}/p/${blockId}`);
    await expect(p.getByTestId("price")).toHaveText("from $3");
    await p.getByRole("link", { name: "Buy from $3" }).click();
    await p.getByRole("button", { name: /Smile to pay/ }).click();
    await fundViaPay(p);
    if (cents) {
      await p.getByRole("button", { name: "Other" }).click();
      await p.getByLabel("Amount in dollars").fill(cents);
    }
    return { c, p };
  };

  // buyer one pays the floor
  const one = await buy(null);
  await one.p.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(one.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const receipt = one.p.url().match(/\/r\/([0-9]+)/)![1];
  await one.p.getByRole("link", { name: "Open what you bought" }).click();
  const key1 = (await one.p.getByTestId("secret").textContent())!;
  expect(["KEY-AAAA-1111", "KEY-BBBB-2222"]).toContain(key1);
  await one.p.screenshot({ path: `e2e/shots/${info.project.name}/61-key.png`, fullPage: true });
  // asking again gives the same key, not a second one
  await one.p.reload();
  await expect(one.p.getByTestId("secret")).toHaveText(key1);

  // buyer two tries to pay less than the floor, cannot, then pays more than asked
  const two = await buy("1");
  await expect(two.p.getByRole("button", { name: /Smile to pay/ })).toBeDisabled();
  await two.p.getByLabel("Amount in dollars").fill("8");
  await two.p.getByRole("button", { name: /Smile to pay \$8\.00/ }).click();
  await expect(two.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await two.p.getByRole("link", { name: "Open what you bought" }).click();
  const key2 = (await two.p.getByTestId("secret").textContent())!;
  expect(key2).not.toBe(key1);
  expect(["KEY-AAAA-1111", "KEY-BBBB-2222"]).toContain(key2);

  // no keys left: the product says so and cannot be bought
  const c3 = await browser.newContext({ ...info.project.use });
  const three = await c3.newPage();
  await three.goto(`/${handle}/p/${blockId}`);
  await expect(three.getByText("Sold out: the seller has no keys left.")).toBeVisible();
  await expect(three.getByRole("link", { name: /Buy from/ })).toHaveCount(0);
  await three.screenshot({ path: `e2e/shots/${info.project.name}/62-sold-out.png`, fullPage: true });

  // the buyer's library lists it and leads back to the key
  await one.p.goto("/app/library");
  await expect(one.p.getByTestId("library-item")).toHaveCount(1);
  await expect(one.p.getByTestId("library-item")).toContainText("Brush plugin");
  await one.p.screenshot({ path: `e2e/shots/${info.project.name}/63-library.png`, fullPage: true });
  await one.p.getByTestId("library-item").click();
  await expect(one.p.getByTestId("secret")).toHaveText(key1);

  // the invoice names the item, the seller and the buyer, from the chain
  await one.p.goto(`/r/${receipt}`);
  await one.p.getByRole("link", { name: "Invoice for this payment" }).click();
  await expect(one.p.getByRole("heading", { name: "Invoice" })).toBeVisible();
  await expect(one.p.getByTestId("item")).toHaveText("Brush plugin");
  await expect(one.p.getByTestId("seller")).toHaveText(handle);
  await expect(one.p.getByText(/Transaction 0x[0-9a-f]{64}/)).toBeVisible();
  await one.p.screenshot({ path: `e2e/shots/${info.project.name}/64-invoice.png`, fullPage: true });

  // the seller sees the stock at zero
  await page.goto(`/${handle}/p/${blockId}`);
  await expect(page.getByText("0 unused keys in stock.")).toBeVisible();
  await one.c.close();
  await two.c.close();
  await c3.close();
});
