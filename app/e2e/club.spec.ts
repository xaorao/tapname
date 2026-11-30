import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * A club with two seats and three posts: one for everyone, one for members, one for the dearer seat.
 * A fan joins the cheaper seat, reads what that seat includes and nothing more, then moves up.
 */
test("a club: joining opens the posts a seat includes, and only those", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 404/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("club");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // the club: Friend $3, Best friend $8
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Club/ }).click();
  await page.getByLabel("Title").fill("Cat Club");
  await page.getByLabel("Seat 1 perks").fill("Sketches every week");
  await page.getByRole("button", { name: "Add a seat" }).click();
  await page.getByLabel("Seat 2 name").fill("Best friend");
  await page.getByLabel("Seat 2 dollars a month").fill("8");
  await page.getByLabel("Seat 2 dollars a month").blur();
  await page.getByLabel("Seat 2 perks").fill("A doodle of your pet");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");

  const addPost = async (title: string, preview: string, audience: string | null, body: string) => {
    await page.getByRole("button", { name: "Add a block" }).click();
    await page.getByRole("button", { name: /^Post/ }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Preview, shown to everyone").fill(preview);
    if (audience) await page.getByLabel("Who can read the rest").selectOption({ label: audience });
    await page.getByLabel("The rest of the post").fill(body);
    await page.getByRole("button", { name: "Save post" }).click();
    await expect(page.getByText("Post saved.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
  };
  await addPost("Hello everyone", "A note for all.", null, "PUBLIC-BODY welcome to my page");
  await addPost("This week's sketches", "Three sleepy cats.", "Cat Club: Friend and above", "MEMBER-BODY the sketches are here");
  await addPost("Secret sticker", "For best friends.", "Cat Club: Best friend and above", "VIP-BODY the secret sticker");
  await shot("80-club-builder");

  const ids = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { id: string; type: string; title: string }) => [b.title, b.id]))) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];

  // ── a visitor ──
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  const html = await (await fan.goto(`/${handle}`))!.text();
  expect(html).not.toContain("MEMBER-BODY");
  expect(html).not.toContain("VIP-BODY");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/81-page-club.png`, fullPage: true });

  await fan.goto(`/${handle}/post/${id("Hello everyone")}`);
  await expect(fan.getByTestId("post-body")).toContainText("PUBLIC-BODY");
  const memberPost = `/${handle}/post/${id("This week's sketches")}`;
  const htmlLocked = await (await fan.goto(memberPost))!.text();
  expect(htmlLocked).not.toContain("MEMBER-BODY");
  await expect(fan.getByTestId("post-locked")).toContainText("Join as Friend or above");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/82-post-locked.png`, fullPage: true });

  // join as Friend from the locked post
  await fan.getByRole("link", { name: /Join as Friend, \$3 a month/ }).click();
  await expect(fan.getByRole("heading", { name: "Cat Club: Friend" })).toBeVisible();
  await expect(fan.getByRole("button", { name: /1 month/ })).toHaveAttribute("aria-pressed", "true");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/83-join.png`, fullPage: true });
  await fan.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  await sendQie((await fan.getByTestId("address").textContent())!.trim() as `0x${string}`, "400");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await expect(fan.getByRole("heading", { name: "Cat Club: Friend" })).toBeVisible(); // came back to the same seat
  await fan.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });

  // straight away, the member post opens; the dearer seat's post does not
  await fan.goto(memberPost);
  await expect(fan.getByTestId("post-body")).toContainText("MEMBER-BODY the sketches are here");
  await fan.goto(`/${handle}/post/${id("Secret sticker")}`);
  await expect(fan.getByTestId("post-locked")).toContainText("Your seat does not include this. It needs Best friend or above.");
  await fan.goto(`/${handle}/club/${id("Cat Club")}`);
  await expect(fan.getByTestId("membership")).toContainText("Friend, for 30 more days");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/84-club-member.png`, fullPage: true });

  // the owner sees the member
  await page.goto("/app/members");
  await expect(page.getByTestId("member")).toHaveCount(1);
  await expect(page.getByTestId("member")).toContainText("Friend · 30 days left");

  // moving up to Best friend opens the last post
  await fan.getByRole("radio", { name: /Best friend/ }).click();
  await fan.getByRole("link", { name: /Join as Best friend, \$8/ }).click();
  await fan.getByRole("button", { name: /Smile to pay \$8\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await fan.goto(`/${handle}/post/${id("Secret sticker")}`);
  await expect(fan.getByTestId("post-body")).toContainText("VIP-BODY the secret sticker");

  // a stranger, signed out, still gets nothing from the API
  const sc = await browser.newContext({ ...info.project.use });
  const stranger = await sc.newPage();
  await stranger.goto(`/${handle}`);
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const leak = await stranger.evaluate(async ([o, b]) => (await (await fetch(`/api/posts?owner=${o}&block=${b}`)).json()), [owner, id("Secret sticker")]);
  expect(leak.body).toBeUndefined();
  expect(leak.gate.allowed).toBe(false);
  await fc.close();
  await sc.close();
});

test("a free trial opens the club once, and a full seat takes no one new", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("trial");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Club/ }).click();
  await page.getByLabel("Title").fill("Tiny Club");
  await page.getByLabel("Seat 1 most members").fill("1");
  await page.getByLabel("Free trial days").fill("7");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Post/ }).click();
  await page.getByLabel("Title").fill("Members news");
  await page.getByLabel("Who can read the rest").selectOption({ label: "Tiny Club: Friend and above" });
  await page.getByLabel("The rest of the post").fill("TRIAL-BODY only for members");
  await page.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const ids = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { id: string; title: string }) => [b.title, b.id]))) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];
  const clubUrl = `/${handle}/club/${id("Tiny Club")}`;

  // a newcomer tries it free: no payment, no money needed
  const tc = await browser.newContext({ ...info.project.use });
  const trier = await tc.newPage();
  await addPasskeyDevice(tc, trier);
  await trier.goto(clubUrl);
  await expect(trier.getByText("1 of 1 seat left")).toBeVisible();
  await trier.getByRole("button", { name: "Try Friend free for 7 days" }).click();
  await expect(trier.getByTestId("membership")).toContainText("You are on a free trial: Friend, for 7 more days");
  await trier.screenshot({ path: `e2e/shots/${info.project.name}/85-trial.png`, fullPage: true });
  await expect(trier.getByRole("button", { name: /Try Friend free/ })).toHaveCount(0); // once only
  await trier.goto(`/${handle}/post/${id("Members news")}`);
  await expect(trier.getByTestId("post-body")).toContainText("TRIAL-BODY only for members");

  // someone pays for the one seat
  const pc = await browser.newContext({ ...info.project.use });
  const payer = await pc.newPage();
  await addPasskeyDevice(pc, payer);
  await payer.goto(clubUrl);
  await payer.getByRole("link", { name: /Join as Friend, \$3/ }).click();
  await payer.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(payer).toHaveURL(/\/add-money/);
  await sendQie((await payer.getByTestId("address").textContent())!.trim() as `0x${string}`, "200");
  await expect(payer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await payer.getByRole("link", { name: "Back to pay" }).click();
  await payer.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(payer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });

  // the seat is full: a third person cannot join, even by going straight to the pay address
  const lc = await browser.newContext({ ...info.project.use });
  const late = await lc.newPage();
  await late.goto(clubUrl);
  await expect(late.getByText("Full for now", { exact: true })).toBeVisible();
  await expect(late.getByText("Friend is full for now.")).toBeVisible();
  await expect(late.getByRole("link", { name: /Join as Friend/ })).toHaveCount(0);
  await late.screenshot({ path: `e2e/shots/${info.project.name}/86-seat-full.png`, fullPage: true });
  // while the seats are still being counted, the full seat is never shown as open
  let release!: () => void;
  const answered = new Promise<void>((r) => (release = r));
  await late.route("**/api/club?**", async (route) => {
    await answered;
    await route.continue();
  });
  await late.reload();
  await expect(late.getByTestId("club-checking")).toBeVisible();
  await expect(late.getByRole("link", { name: /Join as Friend/ })).toHaveCount(0);
  await expect(late.getByText(/of 1 seat left/)).toHaveCount(0);
  release();
  await expect(late.getByText("Friend is full for now.")).toBeVisible();
  await late.unrouteAll({ behavior: "wait" });
  await late.goto(`/${handle}/pay?block=${id("Tiny Club")}&tier=x`);
  await expect(late).toHaveURL(new RegExp(`${clubUrl}$`));
  // the member who holds it can still add a month
  await payer.goto(clubUrl);
  await expect(payer.getByRole("link", { name: "Add a month as Friend" })).toBeVisible();
  void shot;
  await tc.close();
  await pc.close();
  await lc.close();
});
