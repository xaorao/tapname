import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Four smaller things: bringing links over by pasting them, an automatic thank-you on every payment,
 * finding events by city, and the public check a bot uses to see whether an account is a paid-up member.
 */
test("pasted links, automatic thank-you, events by city, and the membership check", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  void shot;
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("mixed");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // ── pasting links ──
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByLabel("Links to bring over").fill(["My shop https://example.com/shop", "twitch.tv/mochi", "not a link at all", "javascript:alert(1)"].join("\n"));
  await page.getByRole("button", { name: "Add these links" }).click();
  await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 20_000 });
  await expect(page.getByTestId("block")).toHaveCount(3); // the treat jar and two links

  // ── a club, an event in Kyoto with an online link, and the automatic thank-you ──
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Club/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Cat Club");
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Event/ }).click();
  const eventTitle = `Sketch night ${handle}`;
  await page.getByLabel("Title", { exact: true }).fill(eventTitle);
  await page.getByLabel("Where (a place, or a link for an online event)").fill("https://meet.example.com/SECRET-ROOM");
  await page.getByLabel("City").fill("Kyoto");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await page.goto("/app/widgets");
  await page.getByLabel("Automatic thank-you words").fill("AUTO-THANKS you are the best!");
  await page.getByRole("region", { name: "Automatic thank-you" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. New payments will be thanked.")).toBeVisible();

  // the public page has the two pasted links and nothing from the junk lines
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  await fan.goto(`/${handle}`);
  await expect(fan.getByRole("link", { name: /My shop/ })).toHaveAttribute("href", "https://example.com/shop");
  await expect(fan.getByRole("link", { name: /twitch\.tv/ })).toHaveAttribute("href", "https://twitch.tv/mochi");
  expect(await fan.content()).not.toContain("javascript:alert");

  // ── events by city ──
  await fan.goto("/discover");
  await fan.getByRole("link", { name: "Events near you" }).click();
  await expect(fan.getByTestId("event-listing").filter({ hasText: eventTitle })).toHaveCount(1);
  await fan.getByLabel("City").fill("kyoto");
  await fan.getByRole("button", { name: "Show" }).click();
  await expect(fan.getByTestId("event-listing").filter({ hasText: eventTitle })).toContainText("Kyoto");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/260-events.png`, fullPage: true });
  expect(await fan.content()).not.toContain("SECRET-ROOM"); // an online event's link is only ever on a ticket
  await fan.goto("/discover/events?city=Osaka");
  await expect(fan.getByTestId("event-listing").filter({ hasText: eventTitle })).toHaveCount(0);

  // ── the automatic thank-you appears under a new payment ──
  await fan.goto(`/${handle}/pay?amount=100`);
  await fan.getByLabel("Say something nice (optional)").fill("hello from a fan");
  await fan.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  await sendQie((await fan.getByTestId("address").textContent())!.trim() as `0x${string}`, "300");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await fan.getByLabel("Say something nice (optional)").fill("hello from a fan");
  await fan.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await fan.goto(`/${handle}/wall`);
  await expect(fan.getByTestId("public-wall-entry")).toContainText("hello from a fan");
  await expect(fan.getByTestId("public-wall-entry")).toContainText("AUTO-THANKS you are the best!");

  // ── the membership check ──
  const fanWallet = await fan.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);
  const check = async (account: string) => (await (await fan.request.get(`/api/v1/members?payee=${handle}&account=${account}`)).json()) as { member: boolean; seats: { clubTitle: string; seat: string; until: number }[] };
  expect((await check(fanWallet)).member).toBe(false); // a $1 treat is not a membership
  await fan.goto(`/${handle}`);
  await fan.getByRole("link", { name: /Cat Club/ }).click();
  await fan.getByRole("link", { name: /Join/ }).first().click();
  await fan.getByRole("button", { name: /Smile to pay \$3\.00/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  const mine = await check(fanWallet);
  expect(mine.member).toBe(true);
  expect(mine.seats[0]).toMatchObject({ clubTitle: "Cat Club", seat: "Friend" });
  expect(mine.seats[0].until).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);
  expect((await check("0x000000000000000000000000000000000000dEaD")).member).toBe(false);
  expect((await fan.request.get(`/api/v1/members?payee=${handle}&account=nonsense`)).status()).toBe(400);
  expect((await fan.request.get(`/api/v1/members?payee=${handle}&account=${fanWallet}`)).headers()["access-control-allow-origin"]).toBe("*");
  await fc.close();
});
