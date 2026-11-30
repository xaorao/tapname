import type { Page } from "@playwright/test";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Giving a purchase away: the receiver can open it, the giver no longer can, and it can be given only once,
 * only by the person who paid, and only if it was really paid for.
 */
test("gifts: a bought product and a bought course are given once and open only for the receiver", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[349]/);
  test.setTimeout(300_000);
  const claim = async (p: Page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    return p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);
  };
  const person = async (name: string) => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    const handle = uniqueHandle(name);
    return { c, p, handle, wallet: await claim(p, handle) };
  };
  await addPasskeyDevice(context, page);
  const shop = uniqueHandle("shop");
  const owner = await claim(page, shop);
  // a product and a course
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Cat font");
  await page.getByRole("radio", { name: "Some text" }).click();
  await page.getByLabel("Text for buyers").fill("FONT-SECRET the font file");
  await page.getByRole("button", { name: "Save what buyers get" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Course/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Cat class");
  await page.getByLabel("Course price in dollars").fill("6");
  await page.getByLabel("Course price in dollars").blur();
  await page.getByLabel("Lesson 1 is a free preview").uncheck();
  await page.getByLabel("Lesson 1 words").fill("CLASS-SECRET lesson one");
  await page.getByRole("button", { name: "Save lesson 1" }).click();
  await expect(page.getByText("Lesson 1 saved.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const blocks = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks)) as { id: string; type: string; lessons?: { id: string }[] }[];
  const product = `/${shop}/p/${blocks.find((b) => b.type === "product")!.id}`;
  const course = blocks.find((b) => b.type === "course")!;
  const lesson = `/${shop}/course/${course.id}/${course.lessons![0].id}`;

  const giver = await person("giver");
  const friend = await person("friend");
  const stranger = await person("nosy");
  await sendQie(giver.wallet as `0x${string}`, "600");
  const give = (p: Page, receiptId: number, to: string) =>
    p.evaluate(async ([r, t]) => (await fetch("/api/gifts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receiptId: r, to: t }) })).status, [receiptId, to] as const);
  const receiptOf = (p: Page) => Number(new URL(p.url()).pathname.split("/").pop());

  // a plain $1 treat cannot be given: there is nothing to give
  await giver.p.goto(`/${shop}/pay?amount=100`);
  await giver.p.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(giver.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(giver.p.getByRole("button", { name: /Is this a gift/ })).toHaveCount(0);
  expect(await give(giver.p, receiptOf(giver.p), friend.handle)).toBe(404);

  // the giver buys the product and gives it to the friend from the receipt
  await giver.p.goto(product);
  await giver.p.getByRole("link", { name: "Buy for $4" }).click();
  await giver.p.getByRole("button", { name: "Smile to pay $4.00" }).click();
  await expect(giver.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const productReceipt = receiptOf(giver.p);
  // nobody else can give the giver's purchase away, not even to themselves
  expect(await give(stranger.p, productReceipt, stranger.handle)).toBe(404);
  expect(await give(friend.p, productReceipt, friend.handle)).toBe(404);
  expect(await give(giver.p, productReceipt, giver.handle)).toBe(409); // to yourself
  expect(await give(giver.p, productReceipt, "nobody-is-called-this-x")).toBe(404);
  await giver.p.getByRole("button", { name: /Is this a gift/ }).click();
  await giver.p.getByLabel(/Who is .* for\?/).fill(friend.handle);
  await giver.p.screenshot({ path: `e2e/shots/${info.project.name}/270-gift.png`, fullPage: true });
  await giver.p.getByRole("button", { name: "Give it" }).click();
  await expect(giver.p.getByTestId("gift-done")).toContainText(`You gave “Cat font” to ${friend.handle}`);
  // once only
  expect(await give(giver.p, productReceipt, stranger.handle)).toBe(409);

  // it is in the friend's list of things they hold, and gone from the giver's
  await friend.p.goto("/app/library");
  await expect(friend.p.getByTestId("library-item")).toHaveCount(1);
  await expect(friend.p.getByTestId("library-item")).toContainText("Cat font");
  await giver.p.goto("/app/library");
  await expect(giver.p.getByText("Nothing yet.")).toBeVisible();
  // it opens for the friend, and no longer for the giver, on the page or through the API
  await friend.p.goto(product);
  await expect(friend.p.getByTestId("secret")).toHaveText("FONT-SECRET the font file");
  // it says it was a gift, and the friend, who did not pay, cannot post a review as a buyer
  await expect(friend.p.getByTestId("unlocked")).toContainText("This was given to you. It is yours.");
  await expect(friend.p.getByRole("button", { name: "Post my review" })).toHaveCount(0);
  const reviewAs = (p: typeof friend.p) =>
    p.evaluate(async ([o, b]) => (await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, stars: 5, body: "free stuff" }) })).status, [owner, blocks.find((b) => b.type === "product")!.id] as string[]);
  expect(await reviewAs(friend.p)).toBe(403);
  await giver.p.goto(product);
  await expect(giver.p.getByRole("link", { name: "Buy for $4" })).toBeVisible();
  await expect(giver.p.getByTestId("secret")).toHaveCount(0);
  const productApi = `/api/products?owner=${owner}&block=${blocks.find((b) => b.type === "product")!.id}`;
  expect(await giver.p.evaluate(async (u) => (await fetch(u)).text(), productApi)).not.toContain("FONT-SECRET");
  expect(await stranger.p.evaluate(async (u) => (await fetch(u)).text(), productApi)).not.toContain("FONT-SECRET");
  expect(await friend.p.evaluate(async (u) => (await fetch(u)).text(), productApi)).toContain("FONT-SECRET");
  // someone looking at the giver's receipt is not told who it went to
  await stranger.p.goto(`/r/${productReceipt}`);
  await expect(stranger.p.getByTestId("gift-done")).toHaveCount(0);
  await expect(stranger.p.getByText(friend.handle)).toHaveCount(0);

  // a giver who buys it again for themselves has it again
  await giver.p.getByRole("link", { name: "Buy for $4" }).click();
  await giver.p.getByRole("button", { name: "Smile to pay $4.00" }).click();
  await expect(giver.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await giver.p.goto(product);
  await expect(giver.p.getByTestId("secret")).toHaveText("FONT-SECRET the font file");

  // ── the same for a course ──
  await giver.p.goto(`/${shop}/course/${course.id}/buy`);
  await giver.p.getByRole("button", { name: "Smile to pay $6.00" }).click();
  await expect(giver.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  expect(await give(giver.p, receiptOf(giver.p), friend.handle)).toBe(200);
  await friend.p.goto(lesson);
  await expect(friend.p.getByTestId("lesson-body")).toContainText("CLASS-SECRET lesson one");
  await giver.p.goto(lesson);
  await expect(giver.p.getByTestId("lesson-locked")).toContainText("This lesson is for buyers");
  expect(await giver.p.evaluate(async (u) => (await fetch(u)).text(), `/api/courses?owner=${owner}&block=${course.id}&lesson=${course.lessons![0].id}`)).not.toContain("CLASS-SECRET");
  for (const x of [giver, friend, stranger]) await x.c.close();
});
