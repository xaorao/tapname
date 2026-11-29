import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** What real devices and browsers do that the happy path does not show. */
test("passkeys: in-app browsers are warned, a registration from another site is refused, and a lost registration is recovered", async ({ browser, page, context, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 403/, /status of 500/);
  test.setTimeout(120_000);

  // 1. Instagram's own browser: the claim and pay screens say to open the page in Safari or Chrome
  const insta = await browser.newContext({ ...info.project.use, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101" });
  const ip = await insta.newPage();
  await ip.goto("/start");
  await expect(ip.getByTestId("in-app")).toBeVisible();
  await ip.goto("/anish.qie/pay?amount=100");
  await expect(ip.getByTestId("in-app")).toBeVisible();
  await ip.screenshot({ path: `e2e/shots/${info.project.name}/295-in-app.png`, fullPage: true });
  await insta.close();
  // and an ordinary browser is not warned
  await page.goto("/start");
  await expect(page.getByTestId("in-app")).toHaveCount(0);

  // 2. a passkey registration sent from another site is refused
  const res = await page.request.post("/api/account/register", { headers: { origin: "https://evil.example" }, data: { credentialId: "x".repeat(20), x: "0x1", y: "0x2", label: "x" } });
  expect(res.status()).toBe(403);

  // 3. the passkey is made but its registration never arrives: the next try uses the same passkey, not a new one
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("lost");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  let dropped = false;
  await page.route("**/api/account/register", async (route) => {
    if (!dropped) {
      dropped = true;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Something went wrong on our side." }) });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Your passkey is kept on this device");
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("tn_pending_passkey") || "null"));
  expect(kept?.credentialId).toBeTruthy();
  await shot("296-lost-registration");
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const me = (await (await page.request.get("/api/account/me")).json()).account;
  expect(me.credentialId).toBe(kept.credentialId);
  expect(await page.evaluate(() => localStorage.getItem("tn_pending_passkey"))).toBeNull();
});
