import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Tools: the owner's statistics count views and clicks without identifying anyone, show where money came from,
 * and list the audience with a file to save. Nobody else can read them.
 */
test("statistics, earnings by source, and the audience list", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[14]/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("shop");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Link/ }).click();
  await page.getByLabel("Title").fill("My sticker shop");
  await page.getByLabel("Web address").fill("https://example.com/stickers");
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Cat font");
  await page.getByRole("radio", { name: "Some text" }).click();
  await page.getByLabel("Text for buyers").fill("the font");
  await page.getByRole("button", { name: "Save what buyers get" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const counted = (p: typeof page) => p.waitForResponse((r) => r.url().endsWith("/api/stats") && r.request().method() === "POST");

  // the owner looking at their own page is not a view
  await Promise.all([counted(page), page.goto(`/${handle}`)]);

  // visitor one: sees the page twice (one view), and clicks the link
  const c1 = await browser.newContext({ ...info.project.use, userAgent: "visitor-one" });
  await c1.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>shop</title>shop" }));
  const v1 = await c1.newPage();
  await Promise.all([counted(v1), v1.goto(`/${handle}`)]);
  await Promise.all([counted(v1), v1.reload()]);
  const [shopTab] = await Promise.all([v1.waitForEvent("popup"), counted(v1), v1.getByRole("link", { name: /My sticker shop/ }).click()]);
  await shopTab.close();

  // visitor two: sees the page, follows, and buys the product
  const c2 = await browser.newContext({ ...info.project.use, userAgent: "visitor-two" });
  const v2 = await c2.newPage();
  await addPasskeyDevice(c2, v2);
  await Promise.all([counted(v2), v2.goto(`/${handle}`)]);
  await v2.getByRole("button", { name: `Follow ${handle}` }).click();
  await expect(v2.getByRole("button", { name: `Stop following ${handle}` })).toBeVisible({ timeout: 30_000 });
  const wallet = (await v2.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`;
  await sendQie(wallet, "300");
  await Promise.all([counted(v2), v2.getByRole("link", { name: /Cat font/ }).click()]);
  await v2.getByRole("link", { name: "Buy for $4" }).click();
  await v2.getByRole("button", { name: "Smile to pay $4.00" }).click();
  await expect(v2.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });

  // the owner's statistics
  await page.goto("/app/stats");
  await expect(page.getByTestId("stat-views")).toContainText("2");
  await expect(page.getByTestId("stat-clicks")).toContainText("2");
  await expect(page.getByTestId("stat-cents")).toContainText("$4.00");
  await expect(page.getByTestId("stat-payments")).toContainText("50% of views");
  await expect(page.getByTestId("source")).toHaveCount(1);
  await expect(page.getByTestId("source")).toContainText("Cat font");
  await expect(page.getByTestId("source")).toContainText("$4.00 · 1 payment");
  await expect(page.getByTestId("block-stat").filter({ hasText: "My sticker shop" })).toContainText("1 click · 50%");
  await expect(page.getByTestId("block-stat").filter({ hasText: "Cat font" })).toContainText("1 click · 50%");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/170-stats.png`, fullPage: true });
  await page.getByRole("radio", { name: "30 days" }).click();
  await expect(page.getByTestId("stat-views")).toContainText("2");

  // the audience
  await page.getByRole("link", { name: "See your audience" }).click();
  await expect(page.getByTestId("person")).toHaveCount(1);
  await expect(page.getByTestId("person")).toContainText("Friend · follows you");
  await expect(page.getByTestId("person")).toContainText("$4.00");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/171-audience.png`, fullPage: true });
  await page.getByRole("radio", { name: "Members" }).click();
  await expect(page.getByTestId("audience-count")).toHaveText("0 people");
  await page.getByRole("radio", { name: "Followers" }).click();
  await expect(page.getByTestId("audience-count")).toHaveText("1 person");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Save the whole list as a file" }).click()]);
  expect(download.suggestedFilename()).toBe(`${handle}-audience.csv`);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const csv = Buffer.concat(chunks).toString();
  expect(csv.split("\n")[0]).toBe("name,level,given_usd,payments,last_seen_utc,follows,member");
  expect(csv.split("\n")[1]).toMatch(/,Friend,4\.00,1,.*,yes,no$/);

  // nobody else can read them
  expect(await v1.evaluate(async () => (await fetch("/api/stats?days=7")).status)).toBe(401);
  expect(await v1.evaluate(async () => (await fetch("/api/stats?what=audience.csv")).status)).toBe(401);
  // a signed-in visitor with no page gets nothing of the owner's either
  expect(await v2.evaluate(async () => (await fetch("/api/stats?what=audience")).status)).toBe(404);
  await c1.close();
  await c2.close();
});
