import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Coming back: support adds up to a level, the level opens posts, a streak starts, the leaderboard has
 * time windows, and the fan gets a badge they can show. A payment made without a name earns no public badge.
 */
test("levels open posts, a streak starts, and badges can be shown", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(300_000);
  const claim = async (p: typeof page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  };
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("idol");
  await claim(page, handle);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Post/ }).click();
  await page.getByLabel("Title").fill("Thank-you sketch");
  await page.getByLabel("Preview, shown to everyone").fill("A sketch for my good friends.");
  await page.getByLabel("Who can read the rest").selectOption({ label: "Supporters: Good friend and above ($10 given)" });
  await page.getByLabel("The rest of the post").fill("LEVEL-BODY the thank-you sketch");
  await page.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const postId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "post").id);
  const post = `/${handle}/post/${postId}`;

  // a fan with their own page
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  const fanHandle = uniqueHandle("fan");
  await claim(fan, fanHandle);
  const wallet = (await fan.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`;
  await sendQie(wallet, "400");

  // locked: the body is not in the page, and the fan is told what it takes
  const html = await (await fan.goto(post))!.text();
  expect(html).not.toContain("LEVEL-BODY");
  await expect(fan.getByTestId("post-locked")).toContainText("level 2, Good friend");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/140-level-locked.png`, fullPage: true });

  // $3 first: a Friend, not yet enough
  await fan.goto(`/${handle}/pay?amount=300`);
  await fan.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  // the receipt says so at once when a payment takes you up a level
  await expect(fan.getByTestId("level-up")).toContainText(`You are now a Friend of ${handle}!`);
  await fan.goto(`/${handle}/wall`);
  await expect(fan.getByTestId("standing")).toContainText("You are a Friend");
  await expect(fan.getByTestId("standing")).toContainText("$7.00 more to become a Good friend");
  await expect(fan.getByTestId("streak")).toContainText("1 month in a row");
  await fan.goto(post);
  await expect(fan.getByTestId("post-locked")).toContainText("Give $7.00 more");

  // the rest, from the locked post
  await fan.getByRole("link", { name: "Send $7 and read it" }).click();
  await fan.getByRole("button", { name: /Smile to pay \$7\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(fan.getByTestId("level-up")).toContainText(`You are now a Good friend of ${handle}!`);
  await fan.goto(post);
  await expect(fan.getByTestId("post-body")).toContainText("LEVEL-BODY the thank-you sketch");
  await fan.goto(`/${handle}/wall`);
  await expect(fan.getByTestId("standing")).toContainText("You are a Good friend");
  await expect(fan.getByTestId("standing")).toContainText("Level 2 of 5");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/141-standing.png`, fullPage: true });

  // the leaderboard over 7 days has the fan on it
  await fan.getByRole("link", { name: "7 days" }).click();
  await expect(fan).toHaveURL(/top=7/);
  await expect(fan.getByTestId("podium")).toContainText(fanHandle);

  // the badge, in the app and on the public page
  await fan.goto("/app/badges");
  await expect(fan.getByTestId("badge")).toHaveCount(1);
  await expect(fan.getByTestId("badge")).toContainText(`Good friend of ${handle}`);
  await fan.getByRole("link", { name: "See the public page of your badges" }).click();
  await expect(fan).toHaveURL(new RegExp(`/${fanHandle}/supports$`));
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/142-badges.png`, fullPage: true });

  // a payment that does not cross a level says nothing about levels; opening an old receipt never does
  await fan.goto(`/${handle}/pay?amount=100`);
  await fan.getByRole("button", { name: /Smile to pay \$1\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(fan.getByTestId("level-up")).toHaveCount(0);

  // someone else: sees the fan's badge, cannot read the post, and has no standing shown
  const sc = await browser.newContext({ ...info.project.use });
  const stranger = await sc.newPage();
  await stranger.goto(`/${fanHandle}/supports`);
  await expect(stranger.getByTestId("badge")).toContainText(`Good friend of ${handle}`);
  await stranger.goto(post);
  await expect(stranger.getByTestId("post-locked")).toBeVisible();
  await stranger.goto(`/${handle}/wall`);
  await expect(stranger.getByTestId("standing")).toHaveCount(0);

  // a payment without a name to a second person earns no public badge
  const other = uniqueHandle("shy");
  const oc = await browser.newContext({ ...info.project.use });
  const o = await oc.newPage();
  await addPasskeyDevice(oc, o);
  await claim(o, other);
  await fan.goto(`/${other}/pay?amount=500`);
  await fan.getByLabel("Do not show my name").check();
  await fan.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await stranger.goto(`/${fanHandle}/supports`);
  await expect(stranger.getByTestId("badge")).toHaveCount(1);
  await expect(stranger.getByText(other)).toHaveCount(0);
  // recommendations: someone who pays the fan is shown who the fan supports, but not the one she supports unnamed
  await sendQie((await o.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`, "100");
  await o.goto(`/${fanHandle}/pay?amount=100`);
  await o.getByRole("button", { name: /Smile to pay \$1\.00/ }).click();
  await expect(o.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(o.getByTestId("recommended")).toContainText(handle);
  await expect(o.getByTestId("recommended")).not.toContainText(other);
  await o.getByTestId("recommended").getByRole("link", { name: handle }).click();
  await expect(o).toHaveURL(new RegExp(`/${handle}$`));
  // the fan's year: what she gave by name ($3 + $7 + $1; the unnamed $5 is left out) and what she received
  await stranger.goto(`/${fanHandle}/recap`);
  await expect(stranger.getByTestId("recap-gave")).toContainText("$11.00");
  await expect(stranger.getByTestId("recap-gave")).toContainText("to 1 person, in 3 payments");
  await expect(stranger.getByTestId("recap-gave")).toContainText(`Biggest fan of ${handle}`);
  await expect(stranger.getByTestId("recap-gave")).not.toContainText(other);
  await expect(stranger.getByTestId("recap-got")).toContainText("$1.00");
  await stranger.screenshot({ path: `e2e/shots/${info.project.name}/143-recap.png`, fullPage: true });
  const card = await stranger.request.get(`/${fanHandle}/recap/opengraph-image`);
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toContain("image/png");
  for (const c of [fc, sc, oc]) await c.close();
});
