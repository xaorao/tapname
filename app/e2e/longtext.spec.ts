import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** The longest name and line allowed, in scripts other than English, never break the page at 320px. */
test("the longest name and line in Japanese, Arabic and Hindi fit the page and the pay screen at 320px", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({ ...info.project.use, viewport: { width: 320, height: 720 } });
  const page = await ctx.newPage();
  await addPasskeyDevice(ctx, page);
  const handle = uniqueHandle("long");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const name = "ねこの絵をかく人ねこの絵をかく人ねこの絵をかく人ねこの絵をかく人ねこの絵を".slice(0, 40);
  const bio = ("أرسم القطط النائمة كل صباح. मैं हर सुबह सोती बिल्लियाँ बनाती हूँ। " + "Supercalifragilisticexpialidociouswordwithoutanyspaces").slice(0, 160);
  await page.locator("section[aria-label='About you'] input").first().fill(name);
  await page.locator("section[aria-label='About you'] textarea").first().fill(bio);
  await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 30_000 });
  for (const path of [`/${handle}`, `/${handle}/pay`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, `${path} scrolls sideways`).toBeLessThanOrEqual(320);
    await page.screenshot({ path: `e2e/shots/${info.project.name}/320-long${path.endsWith("pay") ? "-pay" : ""}.png`, fullPage: true });
  }
  await ctx.close();
});
