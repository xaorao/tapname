import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Trust: a review can only come from someone who bought, the pay screen says when you are paying someone
 * for the first time, and anyone can read a public ledger of what a page has received.
 */
test("reviews only from buyers, a first-time notice, and a public ledger", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 403/);
  test.setTimeout(300_000);
  const mk = async () => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    return { c, p };
  };
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("trust");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Cat font");
  await page.getByRole("radio", { name: "Some text" }).click();
  await page.getByLabel("Text for buyers").fill("the font");
  await page.getByRole("button", { name: "Save what buyers get" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "product").id);
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const product = `/${handle}/p/${blockId}`;
  const review = (p: typeof page, stars: number, body: string) =>
    p.evaluate(async ([o, b, s, t]) => (await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, stars: s, body: t }) })).status, [owner, blockId, stars, body] as const);

  // someone who has not bought cannot review, signed in or not; nor can the seller
  const s = await mk();
  await s.p.goto(`/start?name=${uniqueHandle("shill")}`);
  await s.p.getByRole("button", { name: "Claim it with Face ID" }).click();
  await s.p.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(s.p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await s.p.goto(product);
  await expect(s.p.getByText("No reviews yet")).toBeVisible();
  await expect(s.p.getByLabel("Your review")).toHaveCount(0);
  expect(await review(s.p, 5, "best font ever, trust me")).toBe(403);
  expect(await review(page, 5, "my own product is great")).toBe(403);

  // a buyer: first-time notice, then buys, then reviews
  const b = await mk();
  await b.p.goto(product);
  await b.p.getByRole("link", { name: "Buy for $4" }).click();
  await b.p.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(b.p).toHaveURL(/\/add-money/);
  await sendQie((await b.p.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(b.p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await b.p.getByRole("link", { name: "Back to pay" }).click();
  await b.p.getByRole("button", { name: /Smile to pay \$4\.00/ }).click();
  await expect(b.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await b.p.getByRole("link", { name: "Open what you bought" }).click();
  await b.p.getByRole("radio", { name: "4 stars" }).click();
  await b.p.getByLabel("Your review").fill("Lovely letters. The g is a bit odd.");
  await b.p.getByRole("button", { name: "Post my review" }).click();
  await expect(b.p.getByTestId("review")).toContainText("Lovely letters. The g is a bit odd.");
  await expect(b.p.getByText("4 out of 5 · 1 review")).toBeVisible();
  await b.p.screenshot({ path: `e2e/shots/${info.project.name}/130-review.png`, fullPage: true });
  // editing replaces it: still one review
  await b.p.getByRole("radio", { name: "5 stars" }).click();
  await b.p.getByRole("button", { name: "Update my review" }).click();
  await expect(b.p.getByText("5 out of 5 · 1 review")).toBeVisible();

  // the seller can answer but has no way to remove it
  await page.goto(product);
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await page.getByLabel(/Reply to/).fill("Thank you! I will fix the g.");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByText("Seller: Thank you! I will fix the g.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Delete|Remove|Hide/ })).toHaveCount(0);

  // a stranger sees the review, with a link to the purchase behind it
  await s.p.goto(product);
  await expect(s.p.getByTestId("review")).toContainText("Lovely letters");
  await expect(s.p.getByRole("link", { name: /bought it/ })).toHaveAttribute("href", /\/r\/[0-9]+$/);

  // paying the same person again: the screen says it is not the first time
  await b.p.goto(`/${handle}/pay`);
  await expect(b.p.getByTestId("paid-before")).toContainText("once before");
  // a different signed-in person is told it is their first time
  await s.p.goto(`/${handle}/pay`);
  await expect(s.p.getByTestId("first-time")).toContainText("first time you pay");

  // the public ledger lists the sale, and its line opens the receipt
  await s.p.goto(`/${handle}/ledger`);
  await expect(s.p.getByTestId("ledger-row")).toHaveCount(1);
  await expect(s.p.getByText("1 payment", { exact: true })).toBeVisible();
  await s.p.screenshot({ path: `e2e/shots/${info.project.name}/131-ledger.png`, fullPage: true });
  await s.p.getByTestId("ledger-row").click();
  await expect(s.p.getByRole("heading", { name: /Receipt No\./ })).toBeVisible();
  void shot;
  await s.c.close();
  await b.c.close();
});
