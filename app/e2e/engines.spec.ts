import { expect, test } from "@playwright/test";

/**
 * The screens anyone can open, in Safari's engine (WebKit) and in Firefox, at phone and desktop sizes.
 * These engines have no virtual passkey device in the test tools, so paying is not exercised here: this checks
 * that every public screen loads, lays out, logs no error, and that the pay screen is ready for a passkey.
 */
const PAGES = ["/", "/start", "/limits", "/proof", "/developers", "/discover", "/anish.qie", "/anish.qie/pay?amount=300", "/anish.qie/wall", "/anish.qie/ledger", "/anish.qie/supports"];

test("public screens load, lay out and stay quiet", async ({ page }, info) => {
  test.setTimeout(180_000);
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  for (const path of PAGES) {
    const res = await page.goto(path);
    expect(res!.status(), path).toBe(200);
    await page.waitForLoadState("networkidle");
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, `${path}: scrolls sideways`).toBeLessThanOrEqual(1);
    // the product's own fonts are in use, not a fallback
    expect(await page.evaluate(() => document.fonts.status), path).toBe("loaded");
    await page.screenshot({ path: `e2e/shots/${info.project.name}/${path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png`, fullPage: true });
  }
  expect(problems, "the console must stay clean").toEqual([]);
});

test("the pay screen reads the chain and is ready for a passkey", async ({ page }) => {
  await page.goto("/anish.qie/pay?amount=300");
  // the price and the name come from the chain, whatever the browser
  await expect(page.getByTestId("total")).toContainText("QIE");
  await expect(page.getByRole("button", { name: "Smile to pay $3.00" })).toBeVisible();
  const support = await page.evaluate(async () => ({
    api: typeof window.PublicKeyCredential === "function",
    platform: typeof window.PublicKeyCredential === "function" ? await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false) : false,
  }));
  // Every engine must offer the passkey API. Whether a built-in authenticator exists depends on the machine,
  // so it is reported, not required.
  expect(support.api).toBe(true);
  test.info().annotations.push({ type: "platform authenticator available", description: String(support.platform) });
});

test("following a link from the home page to a name's pay screen works by touch or click", async ({ page }) => {
  await page.goto("/anish.qie");
  await page.getByRole("link", { name: "$3", exact: true }).click();
  await expect(page).toHaveURL(/\/anish\.qie\/pay\?block=.*amount=300/);
  await expect(page.getByRole("button", { name: "Smile to pay $3.00" })).toBeVisible();
});
