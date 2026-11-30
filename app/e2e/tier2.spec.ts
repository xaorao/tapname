import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

type Page = import("@playwright/test").Page;
const wallet = (p: Page) => p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet) as Promise<`0x${string}`>;

/**
 * Tier 2: goals, the creator's own unit word, private and unnamed notes, the public wall with its top supporters,
 * money requests that the chain marks as paid, the new-payment alert, and paying someone again in one tap.
 */
test("goals, private notes, requests and alerts work between a creator and a fan", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("goal");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // the creator's own word for one unit, a goal, and earnings made public
  await page.getByRole("button", { name: /^Send me a treat/ }).click();
  await page.getByLabel("Your word for one (optional)").fill("coffee");
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Goal/ }).click();
  await page.getByLabel("Title").fill("New drawing tablet");
  await page.getByLabel("What it is for").fill("Mine broke last week.");
  await page.getByLabel("Goal in dollars").fill("20");
  await page.getByLabel("Goal in dollars").blur();
  await page.getByLabel("Show how much I have received on my page").check();
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("40-builder-goal");

  // a fan in another browser
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  await fan.goto(`/${handle}`);
  await expect(fan.getByRole("link", { name: /3 coffees/ })).toBeVisible();
  await expect(fan.getByTestId("goal-progress")).toContainText("$0.00 of $20 from 0 people");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/41-page-goal.png`, fullPage: true });

  // the fan gives $10 to the goal, with a private note and without their name
  await fan.getByRole("region", { name: "New drawing tablet" }).getByRole("link", { name: "$10", exact: true }).click();
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  await sendQie((await fan.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await fan.getByLabel("Say something nice (optional)").fill("secret: you are my favourite artist");
  await fan.getByLabel("Keep my note private").check();
  await fan.getByLabel("Do not show my name").check();
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/42-pay-private.png`, fullPage: true });
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const goalReceipt = fan.url().match(/\/r\/([0-9]+)/)![1];
  // the payer sees their own private note on their receipt
  await expect(fan.getByText("secret: you are my favourite artist")).toBeVisible();

  // the creator is told at once, without the payer being named, wherever they are in the app
  await expect(page.getByTestId("payment-toast")).toContainText("Someone kind just sent you", { timeout: 25_000 });
  await shot("43-toast");

  // public page: the goal moved, the total shows, the note and the name do not
  await fan.goto(`/${handle}`);
  await expect(fan.getByTestId("goal-progress")).toContainText(/\$(9\.9\d|10\.0\d) of \$20 from 1 person/);
  await expect(fan.getByText(/in all/)).toBeVisible();
  await expect(fan.getByText("Someone kind")).toBeVisible();
  await expect(fan.getByText("secret: you are my favourite artist")).toHaveCount(0);

  // a stranger opening the receipt sees neither the note nor who paid
  const sc = await browser.newContext({ ...info.project.use });
  const stranger = await sc.newPage();
  await stranger.goto(`/r/${goalReceipt}`);
  await expect(stranger.getByTestId("payer")).toHaveText("Someone kind");
  await expect(stranger.getByText("secret: you are my favourite artist")).toHaveCount(0);
  await stranger.goto(`/${handle}/wall`);
  await expect(stranger.getByTestId("public-wall-entry")).toHaveCount(1);
  await expect(stranger.getByText("secret: you are my favourite artist")).toHaveCount(0);
  await stranger.screenshot({ path: `e2e/shots/${info.project.name}/44-public-wall.png`, fullPage: true });

  // the creator, and only the creator, reads the private note
  await page.goto("/app/wall");
  await expect(page.getByText("secret: you are my favourite artist")).toBeVisible();
  await expect(page.getByText("private note: only you see it")).toBeVisible();
  await expect(page.getByText("name hidden from others")).toBeVisible();

  // ── a money request: made, paid through its link, marked paid by the chain ──
  await page.goto("/send");
  await page.getByRole("button", { name: "Request", exact: true }).click();
  await page.getByRole("button", { name: "4", exact: true }).click();
  await page.getByLabel("Note").fill("ramen last night");
  await page.getByRole("button", { name: "Ask for $4" }).click();
  const link = `http://${(await page.getByTestId("request-link").first().textContent())!}`;
  expect(link).toMatch(/\/q\/[a-z0-9]{10}$/);
  await shot("45-request-made");

  await fan.goto(link);
  await expect(fan.getByRole("heading", { name: /asks for \$4/ })).toBeVisible();
  await expect(fan.getByText("ramen last night")).toBeVisible();
  await expect(fan.getByRole("group", { name: "Amount" })).toHaveCount(0); // the asker set the amount
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/46-request-open.png`, fullPage: true });
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await fan.goto(link);
  await expect(fan.getByRole("heading", { name: "This request was paid" })).toBeVisible();
  await page.goto("/send");
  await page.getByRole("button", { name: "Request", exact: true }).click();
  await expect(page.getByTestId("request").first()).toContainText("paid");

  // a request that is cancelled cannot be paid
  await page.getByRole("button", { name: "7", exact: true }).click();
  await page.getByRole("button", { name: "Ask for $7" }).click();
  const link2 = `http://${(await page.getByTestId("request-link").first().textContent())!}`;
  expect(link2).not.toBe(link);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("request").first()).toContainText("cancelled");
  await stranger.goto(link2);
  await expect(stranger.getByRole("heading", { name: "This request was cancelled" })).toBeVisible();

  // the person asked can say no, and the asker sees it
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "Ask for $5" }).click();
  const link3 = `http://${(await page.getByTestId("request-link").first().textContent())!}`;
  await stranger.goto(link3);
  await stranger.getByRole("button", { name: "I will not pay this" }).click();
  await stranger.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(stranger.getByRole("heading", { name: "This request was declined" })).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await page.getByRole("button", { name: "Request", exact: true }).click();
  await expect(page.getByTestId("request").first()).toContainText("declined");

  // ── the fan, who has no page, can still open the keypad and pay the same person again in one tap ──
  await fan.goto("/send");
  await fan.getByRole("button", { name: handle, exact: true }).click();
  await expect(fan.getByLabel("Pay to")).toHaveValue(handle);
  await expect(fan.getByTestId("target")).toContainText("a page here");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/47-recent.png`, fullPage: true });

  // top supporter on the public wall is unnamed because every payment of theirs asked for that... except the request
  await stranger.goto(`/${handle}/wall`);
  await expect(stranger.getByTestId("public-wall-entry")).toHaveCount(2);
  await expect(stranger.getByTestId("podium")).toBeVisible();
  void (await wallet(page));
  await fc.close();
  await sc.close();
});
