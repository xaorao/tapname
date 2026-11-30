import type { Page } from "@playwright/test";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * A package of sessions: bought once, counted down as times are booked, a time given back returns the session,
 * and a time taken with a package is closed to everyone else.
 */
test("session packages: buy two sessions, book them, give one back, and the times are held", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[49]/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("coach");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const owner = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);

  // a booking block with three times, and a package of 2 sessions for $30 (singly $18 each)
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Booking/ }).click();
  await page.getByLabel("Title").fill("Drawing lesson");
  const slots: string[] = [];
  for (const days of [3, 4, 5]) {
    const t = new Date(Date.now() + days * 86400_000);
    t.setMinutes(0, 0, 0);
    slots.push(t.toISOString());
    await page.getByLabel("A time you offer").fill(new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
    await page.getByRole("button", { name: "Add time" }).click();
  }
  await page.getByLabel("Sessions in a package").fill("2");
  await page.getByLabel("Package price in dollars").fill("30");
  await page.getByLabel("Package price in dollars").blur();
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking").id as string);
  const book = `/${handle}/book/${blockId}`;
  const call = (p: Page, action: string, slot: string) =>
    p.evaluate(async ([o, b, a, s]) => (await fetch("/api/packs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: a, owner: o, blockId: b, slot: s }) })).status, [owner, blockId, action, slot]);

  // a buyer sees the offer; without a package, a time cannot be taken for free
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/start?name=${uniqueHandle("pupil")}`);
  await buyer.getByRole("button", { name: "Claim it with Face ID" }).click();
  await buyer.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(buyer).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await sendQie((await buyer.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as `0x${string}`, "400");
  await buyer.goto(book);
  await expect(buyer.getByTestId("pack")).toContainText("2 sessions for $30");
  await expect(buyer.getByTestId("pack")).toContainText("save $6");
  expect(await call(buyer, "book", slots[0])).toBe(409);
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/240-pack-offer.png`, fullPage: true });

  // buy it
  await buyer.getByRole("link", { name: "Buy the package" }).click();
  await buyer.getByRole("button", { name: "Smile to pay $30.00" }).click();
  await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await buyer.getByRole("link", { name: "Book your sessions" }).click();
  await expect(buyer.getByTestId("pack-left")).toHaveText("2 of 2 sessions left");

  // book two times; the third is refused
  await buyer.getByTestId("pack-slot").first().click();
  await expect(buyer.getByTestId("pack-left")).toHaveText("1 of 2 sessions left");
  await buyer.getByTestId("pack-slot").first().click();
  await expect(buyer.getByTestId("pack-left")).toHaveText("0 of 2 sessions left");
  await expect(buyer.getByTestId("pack-mine")).toHaveCount(2);
  await expect(buyer.getByTestId("pack-slot")).toHaveCount(0);
  expect(await call(buyer, "book", slots[2])).toBe(409);
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/241-pack-booked.png`, fullPage: true });

  // those two times are closed to everyone else, to pay for or to take
  const sc = await browser.newContext({ ...info.project.use });
  const stranger = await sc.newPage();
  await stranger.goto(book);
  await expect(stranger.getByTestId("slot")).toHaveCount(1);
  await stranger.goto(`${book}?slot=${encodeURIComponent(slots[0])}`);
  await expect(stranger.getByRole("button", { name: /Smile to pay/ })).toHaveCount(0);

  // the owner sees who booked with a package
  await page.goto(book);
  await expect(page.getByTestId("pack-booked")).toHaveCount(2);

  // giving a time back returns the session and reopens the time
  await buyer.getByRole("button", { name: "Give it back" }).first().click();
  await expect(buyer.getByTestId("pack-left")).toHaveText("1 of 2 sessions left");
  await expect(buyer.getByTestId("pack-mine")).toHaveCount(1);
  await stranger.goto(book);
  await expect(stranger.getByTestId("slot")).toHaveCount(2);
  // a session used for a time already inside the cancel window is kept, and the screen says so rather than offering a
  // button that would be refused
  const soon = new Date(Date.now() + 3 * 3600_000);
  soon.setMinutes(0, 0, 0);
  await page.goto("/app");
  await page.getByRole("button", { name: /^Drawing lesson/ }).first().click();
  await page.getByLabel("A time you offer").fill(new Date(soon.getTime() - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Add time" }).click();
  await expect
    .poll(async () => page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking").slots.length as number))
    .toBe(4);
  await buyer.goto(book);
  await expect(buyer.getByTestId("pack-slot")).toHaveCount(3); // the new time, soonest, comes first
  await buyer.getByTestId("pack-slot").first().click();
  await expect(buyer.getByTestId("pack-left")).toHaveText("0 of 2 sessions left");
  await expect(buyer.getByTestId("pack-kept")).toHaveCount(1);
  await expect(buyer.getByRole("button", { name: "Give it back" })).toHaveCount(1);
  // nobody can give back a time that is not theirs
  await stranger.goto(`/start?name=${uniqueHandle("other")}`);
  await addPasskeyDevice(sc, stranger);
  await stranger.getByRole("button", { name: "Claim it with Face ID" }).click();
  await stranger.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(stranger).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  expect(await call(stranger, "cancel", slots[1])).toBe(404);
  expect(await call(stranger, "book", slots[2])).toBe(409);
  await bc.close();
  await sc.close();
});
