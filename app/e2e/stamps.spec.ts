import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/** A stamp card: payments fill it, a small payment does not, a full card is exchanged once, and then a new card starts. */
test("a stamp card fills from payments and is exchanged once", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 403/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("cafe");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Stamp card/ }).click();
  await page.getByLabel("Stamps to fill the card").fill("2");
  await page.getByLabel("Stamps to fill the card").blur();
  await page.getByLabel("Reward for a full card").fill("One free latte");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");

  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/${handle}`);
  await expect(buyer.getByTestId("stamp-card")).toContainText("0 of 2");
  await expect(buyer.getByTestId("stamp-card")).toContainText("One free latte");
  const pay = async (dollars: string, first = false) => {
    await buyer.goto(`/${handle}/pay?amount=${Number(dollars) * 100}`);
    const button = buyer.getByRole("button", { name: `Smile to pay $${dollars}.00` });
    await button.click();
    if (first) {
      await expect(buyer).toHaveURL(/\/add-money/);
      await sendQie((await buyer.getByTestId("address").textContent())!.trim() as `0x${string}`, "400");
      await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
      await buyer.getByRole("link", { name: "Back to pay" }).click();
      await button.click();
    }
    await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  };
  await pay("3", true);
  await buyer.goto(`/${handle}`);
  await expect(buyer.getByTestId("stamp-card")).toContainText("1 of 2");
  // a payment below the stamp amount earns nothing
  await pay("1");
  await buyer.goto(`/${handle}`);
  await expect(buyer.getByTestId("stamp-card")).toContainText("1 of 2");
  await expect(buyer.getByTestId("stamp-reward")).toHaveCount(0);
  await pay("3");
  await buyer.goto(`/${handle}`);
  await expect(buyer.getByTestId("stamp-reward")).toContainText("Your card is full!");
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/150-stamp-full.png`, fullPage: true });
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "stamps").id);
  const code = (await buyer.evaluate(async ([o, b]) => (await (await fetch(`/api/stamps?owner=${o}&block=${b}`)).json()).card.code, [owner, blockId])) as string;

  // the seller's screen: a changed code, a code for card number 2, the real one, and the real one again
  await page.goto("/app/checkin");
  const check = async (c: string) => {
    await page.getByLabel("Ticket or reward code").fill(c);
    await page.getByRole("button", { name: "Check this code" }).click();
  };
  await check(code.slice(0, -3) + "AAA");
  await expect(page.locator("p[role=alert]")).toContainText("not genuine");
  const parts = code.split(".");
  await check([...parts.slice(0, 4), "2", parts[5]].join("."));
  await expect(page.locator("p[role=alert]")).toContainText("not genuine");
  await check(code);
  await expect(page.getByTestId("checkin-result")).toContainText("Give the reward");
  await expect(page.getByTestId("checkin-result")).toContainText("One free latte");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/151-stamp-exchange.png`, fullPage: true });
  await check(code);
  await expect(page.getByTestId("checkin-result")).toContainText("Already used");

  // a new card starts empty
  await buyer.goto(`/${handle}`);
  await expect(buyer.getByTestId("stamp-card")).toContainText("0 of 2");
  await expect(buyer.getByTestId("stamp-reward")).toHaveCount(0);
  await bc.close();
});
