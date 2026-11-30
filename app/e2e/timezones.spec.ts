import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** A time set in one place is the same moment everywhere: a booking made in Kolkata reads right in New York. */
test("a booking time and an event set in India read as the same moment in New York", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const owner = await browser.newContext({ ...info.project.use, timezoneId: "Asia/Kolkata", locale: "en-IN" });
  const page = await owner.newPage();
  await addPasskeyDevice(owner, page);
  const handle = uniqueHandle("tz");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  // 9:30 in the morning, Kolkata time, five days from now
  const day = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Booking/ }).click();
  await page.getByLabel("A time you offer").fill(`${day}T09:30`);
  await page.getByRole("button", { name: "Add time" }).click();
  await expect.poll(async () => page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking")?.slots[0] as string)).toBe(`${day}T04:00:00.000Z`);
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking").id as string);

  // in New York that is 11:00 PM the evening before (India is ten and a half hours ahead of New York in winter)
  const visitor = await browser.newContext({ ...info.project.use, timezoneId: "America/New_York", locale: "en-US" });
  const v = await visitor.newPage();
  await v.goto(`/${handle}/book/${blockId}`);
  const slot = v.getByTestId("slot").first();
  await expect(slot).toBeVisible();
  const expected = new Date(`${day}T04:00:00.000Z`).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  await expect(slot).toHaveText(expected);
  await expect(slot).toContainText("11:00");
  await expect(v.getByText("shown in your own time zone")).toBeVisible();
  await owner.close();
  await visitor.close();
});
