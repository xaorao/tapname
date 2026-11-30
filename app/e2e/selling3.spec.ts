import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Discount codes and posted goods. A code lowers the price for the buyer it is given to and for nobody else;
 * a delivery address can be given only by someone who paid, and is read only by the seller.
 */
test("a discount code and a parcel order", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 40[34]/, /status of 410/, /status of 409/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("post");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a printed zine for $10, posted
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Printed cat zine");
  await page.getByLabel("Price in dollars").fill("10");
  await page.getByLabel("Price in dollars").blur();
  await page.getByLabel("Small print (optional)").fill("Ships worldwide");
  await page.getByRole("radio", { name: "A parcel I post" }).click();
  await page.getByRole("button", { name: "Start selling this" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "product").id);
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);

  // a code: half off, one use
  await page.goto("/app/codes");
  await page.getByLabel("Code").fill("friends50");
  await page.getByLabel("Percent off").fill("50");
  await page.getByLabel("Uses allowed (blank: no limit)").fill("1");
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(page.getByTestId("code")).toContainText("FRIENDS50 · 50% off");
  await shot("70-codes");
  // a code so deep it would go under the smallest payment: the price stops at $0.50, and the buyer is told why
  await page.getByLabel("Code").fill("almostfree");
  await page.getByLabel("Percent off").fill("99");
  await page.getByLabel("Uses allowed (blank: no limit)").fill("");
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(page.getByTestId("code").filter({ hasText: "ALMOSTFREE" })).toBeVisible();

  // the buyer uses the code
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/${handle}/pay?block=${blockId}`);
  await expect(buyer.getByRole("button", { name: /Smile to pay \$10\.00/ })).toBeVisible();
  await buyer.getByLabel("Discount code").fill("nosuchcode");
  await buyer.getByRole("button", { name: "Apply" }).click();
  await expect(buyer.getByText("That code is not known for this seller.")).toBeVisible();
  await buyer.getByLabel("Discount code").fill("almostfree");
  await buyer.getByRole("button", { name: "Apply" }).click();
  await expect(buyer.getByText("ALMOSTFREE: 99% off would go under $0.50, the least a payment can be, so the price is $0.50.")).toBeVisible();
  await expect(buyer.getByRole("button", { name: /Smile to pay \$0\.50/ })).toBeVisible();
  await buyer.getByLabel("Discount code").fill("friends50");
  await buyer.getByRole("button", { name: "Apply" }).click();
  await expect(buyer.getByText("FRIENDS50: 50% off applied.")).toBeVisible();
  await expect(buyer.getByRole("button", { name: /Smile to pay \$5\.00/ })).toBeVisible();
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/71-code-applied.png`, fullPage: true });
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer).toHaveURL(/\/add-money/);
  await sendQie((await buyer.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await buyer.getByRole("link", { name: "Back to pay" }).click();
  await buyer.getByLabel("Discount code").fill("almostfree");
  await buyer.getByRole("button", { name: "Apply" }).click();
  await expect(buyer.getByText("ALMOSTFREE: 99% off would go under $0.50, the least a payment can be, so the price is $0.50.")).toBeVisible();
  await expect(buyer.getByRole("button", { name: /Smile to pay \$0\.50/ })).toBeVisible();
  await buyer.getByLabel("Discount code").fill("friends50");
  await buyer.getByRole("button", { name: "Apply" }).click();
  await buyer.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await buyer.getByRole("link", { name: "Open what you bought" }).click();
  await expect(buyer.getByTestId("unlocked")).toContainText("You bought this. It is yours."); // half price was enough, with the code

  // the buyer gives an address
  await buyer.getByRole("button", { name: "Save delivery address" }).click();
  await expect(buyer.locator("p[role=alert]")).toContainText("Fill in a name, a full address and a country.");
  await buyer.getByLabel("Full name").fill("Yuki Tanaka");
  await buyer.getByLabel("Address", { exact: true }).fill("1-2-3 Sakura Street, Shibuya, Tokyo 150-0001");
  await buyer.getByLabel("Country").fill("Japan");
  await buyer.getByRole("button", { name: "Save delivery address" }).click();
  await expect(buyer.getByTestId("order-status")).toContainText("waiting to be sent");
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/72-order-placed.png`, fullPage: true });

  // a second person: the used-up code is refused, and without paying they cannot give an address or read one
  const sc = await browser.newContext({ ...info.project.use });
  const second = await sc.newPage();
  await addPasskeyDevice(sc, second);
  await second.goto(`/${handle}/pay?block=${blockId}`);
  await second.getByLabel("Discount code").fill("FRIENDS50");
  await second.getByRole("button", { name: "Apply" }).click();
  await expect(second.getByText("That code has been used up.")).toBeVisible();
  await expect(second.getByRole("button", { name: /Smile to pay \$10\.00/ })).toBeVisible();
  // make an account for the second person, then try the order API directly
  await second.goto("/start");
  await second.getByLabel("Pick your name").fill(uniqueHandle("nosy"));
  await second.getByRole("button", { name: "Claim it with Face ID" }).click();
  await second.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(second).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const nosy = await second.evaluate(
    async ([o, b]) => {
      const place = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, name: "Nosy Person", address: "Somewhere 12345 long enough", country: "Nowhere" }) });
      const mine = await (await fetch("/api/orders")).json();
      const theirs = await (await fetch(`/api/orders?owner=${o}&block=${b}`)).json();
      return { place: place.status, mine: mine.orders.length, theirs: theirs.order };
    },
    [owner, blockId],
  );
  expect(nosy).toEqual({ place: 403, mine: 0, theirs: null });

  // the seller sees the order, with the address, and marks it sent
  await page.goto("/app/orders");
  await expect(page.getByTestId("order")).toHaveCount(1);
  await expect(page.getByTestId("order")).toContainText("Yuki Tanaka");
  await expect(page.getByTestId("order")).toContainText("Sakura Street");
  await shot("73-orders");
  await page.getByLabel("Tracking number (optional)").fill("JP123456789");
  await page.getByRole("button", { name: "Mark sent" }).click();
  await expect(page.getByTestId("order")).toContainText("sent");
  await buyer.reload();
  await expect(buyer.getByTestId("order-status")).toContainText("JP123456789");
  // the code shows as used once
  await page.goto("/app/codes");
  await expect(page.getByTestId("code").filter({ hasText: "FRIENDS50" })).toContainText("used 1 of 1");
  await bc.close();
  await sc.close();
});
