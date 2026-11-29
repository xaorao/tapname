import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle, deployment } from "./helpers";
import { parseAbi } from "viem";

const receiptsAbi = parseAbi(["function count() view returns (uint256)"]);

/** A limited product with an extra offered at the pay screen: both bought with one approval; then sold out; then ended. */
test("an order bump in one approval, a buyer limit and a sale end", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("bump");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  const addText = async (title: string, price: string, secret: string) => {
    await page.getByRole("button", { name: "Add a block" }).click();
    await page.getByRole("button", { name: /^Product/ }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Price in dollars").fill(price);
    await page.getByLabel("Price in dollars").blur();
    await page.getByRole("radio", { name: "Some text" }).click();
    await page.getByLabel("Text for buyers").fill(secret);
    await page.getByRole("button", { name: "Save what buyers get" }).click();
    await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
  };
  await addText("Wallpaper pack", "2", "EXTRA-TEXT wallpapers");
  await addText("Limited print", "6", "MAIN-TEXT the print");
  // the print: one buyer only, and it offers the wallpapers as an extra
  await page.getByLabel("Most buyers").fill("1");
  await page.getByLabel("Extra to offer").selectOption({ label: "Wallpaper pack" });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("120-bump-editor");
  const ids = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { id: string; title: string }) => [b.title, b.id]))) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];

  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/${handle}/p/${id("Limited print")}`);
  await expect(buyer.getByText("1 left")).toBeVisible();
  await buyer.getByRole("link", { name: "Buy for $6" }).click();
  await buyer.getByLabel(/Add “Wallpaper pack” for \$2/).check();
  await expect(buyer.getByRole("button", { name: /Smile to pay \$8\.00/ })).toBeVisible();
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/121-bump.png`, fullPage: true });
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer).toHaveURL(/\/add-money/);
  await sendQie((await buyer.getByTestId("address").textContent())!.trim() as Address, "300");
  await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await buyer.getByRole("link", { name: "Back to pay" }).click();
  await buyer.getByLabel(/Add “Wallpaper pack” for \$2/).check();
  const before = await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "count" });
  await buyer.getByRole("button", { name: /Smile to pay \$8\.00/ }).click();
  await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  // one approval, two receipts
  expect((await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "count" })) - before).toBe(2n);
  await buyer.goto("/app/library");
  await expect(buyer.getByTestId("library-item")).toHaveCount(2);
  await buyer.goto(`/${handle}/p/${id("Limited print")}`);
  await expect(buyer.getByTestId("secret")).toHaveText("MAIN-TEXT the print");
  await buyer.goto(`/${handle}/p/${id("Wallpaper pack")}`);
  await expect(buyer.getByTestId("secret")).toHaveText("EXTRA-TEXT wallpapers");

  // the one print is gone: nobody new can buy it, by the button or by the pay address
  const lc = await browser.newContext({ ...info.project.use });
  const late = await lc.newPage();
  await late.goto(`/${handle}/p/${id("Limited print")}`);
  await expect(late.getByText("Sold out. People who already bought it can still open it.")).toBeVisible();
  await expect(late.getByRole("link", { name: /Buy for/ })).toHaveCount(0);
  await late.goto(`/${handle}/pay?block=${id("Limited print")}`);
  await expect(late).toHaveURL(new RegExp(`/${handle}/p/${id("Limited print")}$`));

  // the wallpapers: the seller ends the sale
  await page.getByRole("button", { name: /^Wallpaper pack/ }).click();
  await page.getByLabel("Sale ends").fill("2020-01-01T10:00");
  await expect
    .poll(async () => page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { title: string }) => b.title === "Wallpaper pack").endsAt), { timeout: 15_000 })
    .toMatch(/^2020-01-01|^2019-12-31/);
  await late.goto(`/${handle}/p/${id("Wallpaper pack")}`);
  await expect(late.getByText("This sale has ended.")).toBeVisible();
  await late.goto(`/${handle}/pay?block=${id("Wallpaper pack")}`);
  await expect(late).toHaveURL(new RegExp(`/${handle}/p/${id("Wallpaper pack")}$`));
  // the earlier buyer still has it
  await buyer.reload();
  await expect(buyer.getByTestId("secret")).toHaveText("EXTRA-TEXT wallpapers");
  await bc.close();
  await lc.close();
});
