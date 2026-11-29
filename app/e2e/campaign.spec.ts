import type { Page } from "@playwright/test";
import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Two all-or-nothing campaigns run to their real end time on the chain. One reaches its goal: every pledge goes
 * to the creator with a receipt. One misses: every pledge comes back in full. Nobody presses anything after the end.
 */
test("campaigns: a funded one pays the creator, a missed one refunds every backer, both by themselves", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(420_000);
  const claim = async (p: Page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    return p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string) as Promise<Address>;
  };
  const backer = async (name: string) => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    const wallet = await claim(p, uniqueHandle(name));
    await sendQie(wallet, "500");
    return { c, p, wallet };
  };
  const ann = await backer("ann");
  const bob = await backer("bob");

  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("maker");
  const creator = await claim(page, handle);
  const addCampaign = async (title: string, goal: string) => {
    await page.getByRole("button", { name: "Add a block" }).click();
    await page.getByRole("button", { name: /^Campaign/ }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Goal in dollars").fill(goal);
    await page.getByLabel("Goal in dollars").blur();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
  };
  await addCampaign("Print my zine", "5");
  // two rewards on the zine: one sticker only, and signed zines for anyone
  await page.getByRole("button", { name: "Add a reward" }).click();
  await page.getByLabel("Reward 1 title").fill("A sticker");
  await page.getByLabel("Reward 1 limit").fill("1");
  await page.getByRole("button", { name: "Add a reward" }).click();
  await page.getByLabel("Reward 2 title").fill("A signed zine");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await addCampaign("Trip to the moon", "500");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/200-campaign-editor.png`, fullPage: true });

  // Both campaigns get an end time a little over a minute away, then are started on the chain.
  const endsAt = new Date((Math.floor(Date.now() / 1000) + 110) * 1000).toISOString();
  const ids = (await page.evaluate(async (end) => {
    const me = (await (await fetch("/api/account/me")).json()).account.page;
    const blocks = me.blocks.map((b: { type: string }) => (b.type === "campaign" ? { ...b, endsAt: end } : b));
    await fetch("/api/pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ blocks }) });
    return blocks.filter((b: { type: string }) => b.type === "campaign").map((b: { id: string; title: string }) => [b.title, b.id]);
  }, endsAt)) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];
  await page.reload();
  for (const title of ["Print my zine", "Trip to the moon"]) {
    await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
    await page.getByRole("button", { name: "Start the campaign" }).click();
    await expect(page.getByTestId("campaign-started")).toContainText("Running: 0.00 of", { timeout: 40_000 });
    await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  }
  const zine = `/${handle}/fund/${id("Print my zine")}`;
  const moon = `/${handle}/fund/${id("Trip to the moon")}`;

  // pledges
  const pledge = async (p: Page, url: string, dollars: string, reward?: string) => {
    await p.goto(url);
    if (reward) await p.getByTestId("reward").filter({ hasText: reward }).click();
    else await p.getByRole("group", { name: "Pledge an amount" }).getByRole("link", { name: `$${dollars}`, exact: true }).click();
    await p.getByRole("button", { name: `Smile to pledge $${dollars}.00` }).click();
    await expect(p.getByText("Pledged! Thank you.")).toBeVisible({ timeout: 40_000 });
  };
  const creatorBefore = await pub.getBalance({ address: creator });
  await ann.p.goto(zine);
  await expect(ann.p.getByTestId("reward")).toHaveCount(2);
  await expect(ann.p.getByTestId("reward").first()).toContainText("1 of 1 left");
  await pledge(ann.p, zine, "5", "A sticker");
  await expect(ann.p.getByTestId("my-pledge")).toContainText("You pledged");
  await expect(ann.p.getByTestId("my-reward")).toHaveText("Your reward: A sticker");
  await expect(ann.p.getByTestId("campaign")).toHaveAttribute("data-outcome", "funding");
  await ann.p.screenshot({ path: `e2e/shots/${info.project.name}/201-campaign-pledged.png`, fullPage: true });
  // the one sticker is gone: it cannot be picked, by the page or by its address
  await bob.p.goto(zine);
  await expect(bob.p.getByTestId("reward").first()).toHaveAttribute("data-full", "true");
  await expect(bob.p.getByTestId("reward").first()).toContainText("all gone");
  await bob.p.goto(`${zine}/pledge?amount=500`);
  await expect(bob.p).toHaveURL(new RegExp(`${zine}$`));
  await pledge(bob.p, zine, "15", "A signed zine");
  await expect(bob.p.getByTestId("my-reward")).toHaveText("Your reward: A signed zine");
  const bobBeforeMoon = await pub.getBalance({ address: bob.wallet });
  await pledge(bob.p, moon, "5");
  const bobHeld = bobBeforeMoon - (await pub.getBalance({ address: bob.wallet }));
  expect(bobHeld).toBeGreaterThan(0n);
  // the money is held: the creator has received nothing yet, and no receipt exists for a pledge
  expect(await pub.getBalance({ address: creator })).toBe(creatorBefore);
  await ann.p.goto(`/${handle}/ledger`);
  await expect(ann.p.getByTestId("ledger-row")).toHaveCount(0);
  // the creator sees progress but is offered no pledge buttons on their own campaign
  await page.goto(zine);
  await expect(page.getByTestId("backer")).toHaveCount(2);
  // the creator's list says what to send to whom; other people's view does not
  await expect(page.getByTestId("backer").filter({ hasText: "A signed zine" })).toHaveCount(1);
  await expect(page.getByTestId("backer").filter({ hasText: "A sticker" })).toHaveCount(1);
  await ann.p.goto(zine);
  await expect(ann.p.getByTestId("backer").filter({ hasText: "A signed zine" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Pledge an amount" })).toHaveCount(0);

  // ── the end time passes ──
  await ann.p.goto(zine);
  await expect(ann.p.getByTestId("campaign")).toHaveAttribute("data-outcome", "succeeded", { timeout: 150_000 });
  await expect(ann.p.getByTestId("my-pledge")).toHaveAttribute("data-state", "settled", { timeout: 60_000 });
  await expect(ann.p.getByTestId("state")).toContainText(`Every pledge has reached ${handle}`, { timeout: 60_000 });
  await ann.p.screenshot({ path: `e2e/shots/${info.project.name}/202-campaign-funded.png`, fullPage: true });
  // the creator was paid both pledges less our 1%, and each backer has a receipt
  const gained = (await pub.getBalance({ address: creator })) - creatorBefore;
  const raised = BigInt(await ann.p.evaluate(async ([o, b]) => (await (await fetch(`/api/campaigns?owner=${o}&block=${b}`)).json()).campaign.raised as string, [creator, id("Print my zine")]));
  expect(gained).toBe(raised - raised / 100n);
  await ann.p.getByRole("link", { name: "See your receipt" }).click();
  await expect(ann.p.getByRole("heading", { name: /Receipt No\./ })).toBeVisible();
  await ann.p.goto(`/${handle}/ledger`);
  await expect(ann.p.getByTestId("ledger-row")).toHaveCount(2);

  // the missed one: Bob has everything back, with no fee, and never pressed a thing
  await bob.p.goto(moon);
  await expect(bob.p.getByTestId("campaign")).toHaveAttribute("data-outcome", "failed", { timeout: 60_000 });
  await expect(bob.p.getByTestId("my-pledge")).toHaveAttribute("data-state", "refunded", { timeout: 60_000 });
  await expect(bob.p.getByTestId("my-pledge")).toContainText("came back to you");
  await expect(bob.p.getByTestId("state")).toContainText("The goal was not reached. Every pledge has been sent back.");
  await bob.p.screenshot({ path: `e2e/shots/${info.project.name}/203-campaign-missed.png`, fullPage: true });
  expect(await pub.getBalance({ address: bob.wallet })).toBe(bobBeforeMoon);

  // after the end nobody can pledge: the pledge address leads back to the campaign
  await bob.p.goto(`${moon}/pledge?amount=500`);
  await expect(bob.p).toHaveURL(new RegExp(`${moon}$`));
  await bob.p.goto(`${zine}/pledge?amount=500`);
  await expect(bob.p).toHaveURL(new RegExp(`${zine}$`));
  // the owner's editor shows the fixed result
  await page.goto("/app");
  await page.getByRole("button", { name: /^Print my zine/ }).click();
  await expect(page.getByTestId("campaign-started")).toContainText("Funded:");
  await ann.c.close();
  await bob.c.close();
});
