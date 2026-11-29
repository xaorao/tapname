import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Spreading: follow for free and see what is new, be found in Discover (or opt out), a pay button on the
 * creator's own website, and live alerts for a stream that never show a private note.
 */
test("follow and feed, discover, a website button, and stream alerts", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("star");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const addPost = async (title: string) => {
    await page.getByRole("button", { name: "Add a block" }).click();
    await page.getByRole("button", { name: /^Post/ }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Preview, shown to everyone").fill(`${title} preview`);
    await page.getByLabel("The rest of the post").fill(`${title} body`);
    await page.getByRole("button", { name: "Save post" }).click();
    await expect(page.getByText("Post saved.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
  };
  await addPost("First hello");

  // ── follow, with no account and no money ──
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  await fan.goto(`/${handle}`);
  await expect(fan.getByTestId("followers")).toHaveText("0 followers");
  await fan.getByRole("button", { name: `Follow ${handle}` }).click();
  await expect(fan.getByRole("button", { name: `Stop following ${handle}` })).toBeVisible({ timeout: 30_000 });
  await expect(fan.getByTestId("followers")).toHaveText("1 follower");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/160-follow.png`, fullPage: true });

  // the creator posts again; the follower's feed has it first
  await addPost("Second hello");
  await fan.goto("/app/feed");
  await expect(fan.getByTestId("feed-item").first()).toContainText("Second hello");
  await expect(fan.getByTestId("feed-item")).toHaveCount(2);
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/161-feed.png`, fullPage: true });
  await fan.getByTestId("feed-item").first().click();
  await expect(fan.getByTestId("post-body")).toContainText("Second hello body");
  // the creator sees the count but has no follow button for their own page
  await page.goto(`/${handle}`);
  await expect(page.getByTestId("followers")).toHaveText("1 follower");
  await expect(page.getByRole("button", { name: /Follow/ })).toHaveCount(0);

  // ── discover ──
  const sc = await browser.newContext({ ...info.project.use });
  const stranger = await sc.newPage();
  await stranger.goto(`/discover?sort=new&q=${handle}`);
  await expect(stranger.getByTestId("listing")).toHaveCount(1);
  await expect(stranger.getByTestId("listing")).toContainText("1 follower");
  await stranger.screenshot({ path: `e2e/shots/${info.project.name}/162-discover.png`, fullPage: true });
  await stranger.getByTestId("listing").click();
  await expect(stranger).toHaveURL(new RegExp(`/${handle}$`));

  // ── the button on the creator's own website ──
  await page.goto("/app/widgets");
  await page.getByLabel("Words on the button").fill("Buy me a mochi");
  await page.getByLabel("Float in the corner of every page").check();
  const snippet = (await page.getByTestId("snippet").textContent())!;
  expect(snippet).toContain(`data-name="${handle}"`);
  expect(snippet).toContain('data-mode="floating"');
  await page.screenshot({ path: `e2e/shots/${info.project.name}/163-widgets.png`, fullPage: true });
  // Another site, on a different origin: a real server on this machine. The browser refuses to let a page from
  // anywhere else load a script from this machine, which is a limit of testing locally, not of the widget.
  const blog = createServer((_, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>My blog</title><h1>My blog</h1>${snippet}`);
  });
  await new Promise<void>((done) => blog.listen(0, "127.0.0.1", done));
  const site = await sc.newPage();
  await site.goto(`http://127.0.0.1:${(blog.address() as AddressInfo).port}/`);
  const button = site.getByRole("link", { name: "Buy me a mochi" });
  await expect(button).toBeVisible();
  expect(await button.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  const [popup] = await Promise.all([site.waitForEvent("popup"), button.click()]);
  await expect(popup).toHaveURL(new RegExp(`/${handle}/pay$`));
  await expect(popup.getByRole("button", { name: /Smile to pay/ })).toBeVisible();
  await popup.close();
  await site.close();
  blog.close();

  // ── stream alerts ──
  const overlay = await sc.newPage();
  await overlay.goto((await page.getByTestId("alerts-url").textContent())!);
  await expect(overlay.getByTestId("overlay")).toHaveAttribute("data-ready", "true");
  await expect(overlay.getByTestId("alert")).toHaveCount(0);
  const wallet = (await fan.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`;
  await sendQie(wallet, "300");
  await fan.goto(`/${handle}/pay?amount=300`);
  await fan.getByLabel("Say something nice (optional)").fill("hello stream");
  await fan.getByRole("button", { name: "Smile to pay $3.00" }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(overlay.getByTestId("alert")).toContainText("sent $3.00", { timeout: 15_000 });
  await expect(overlay.getByTestId("alert")).toContainText("hello stream");
  await overlay.screenshot({ path: `e2e/shots/${info.project.name}/164-alert.png` });
  // a private note is paid and announced, but its words never reach the overlay
  await fan.goto(`/${handle}/pay?amount=500`);
  await fan.getByLabel("Say something nice (optional)").fill("SECRET-WORDS for you only");
  await fan.getByLabel("Keep my note private").check();
  await fan.getByRole("button", { name: "Smile to pay $5.00" }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(overlay.getByTestId("alert")).toContainText("sent $5.00", { timeout: 20_000 });
  await expect(overlay.getByText("SECRET-WORDS")).toHaveCount(0);
  const feedJson = await overlay.evaluate(async (u) => (await fetch(u)).text(), `/api/alerts?owner=${await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)}&after=0`);
  expect(feedJson).not.toContain("SECRET-WORDS");
  expect(feedJson).toContain("hello stream");
  await overlay.close();

  // ── opting out of Discover, and unfollowing ──
  await page.getByLabel("Show my page in Discover").uncheck();
  await expect(page.getByText("Your page is out of Discover.")).toBeVisible();
  await stranger.goto(`/discover?sort=new&q=${handle}`);
  await expect(stranger.getByTestId("listing")).toHaveCount(0);
  await fan.goto(`/${handle}`);
  await fan.getByRole("button", { name: `Stop following ${handle}` }).click();
  await expect(fan.getByTestId("followers")).toHaveText("0 followers");
  await fan.goto("/app/feed");
  await expect(fan.getByText("You do not follow anyone yet.")).toBeVisible();
  await fc.close();
  await sc.close();
});
