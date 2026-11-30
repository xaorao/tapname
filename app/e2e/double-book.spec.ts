import { type Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

/** Two people press pay for the same booking time in the same moment: one gets it, the other is told and keeps their money. */
test("two people booking the same time at once: one gets it, the other is refused and keeps their money", async ({ page, context, browser, problems, expected }, info) => {
  void problems;
  expected.push(/status of 409/);
  test.setTimeout(300_000);
  const handle = uniqueHandle("tutor");
  await addPasskeyDevice(context, page);
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  const slot = new Date(Date.now() + 3 * 86400_000);
  slot.setMinutes(0, 0, 0);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Booking/ }).click();
  await page.getByLabel("A time you offer").fill(new Date(slot.getTime() - slot.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Add time" }).click();
  await expect.poll(async () => page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking")?.slots.length as number)).toBe(1);
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "booking").id as string);
  const url = `/${handle}/book/${blockId}?slot=${encodeURIComponent(slot.toISOString())}`;

  const buyers = await Promise.all([0, 1].map(async () => {
    const ctx = await browser.newContext({ ...info.project.use });
    const p = await ctx.newPage();
    await addPasskeyDevice(ctx, p);
    await p.goto(url);
    await p.getByRole("button", { name: /Smile to pay/ }).click();
    await expect(p).toHaveURL(/\/add-money/, { timeout: 60_000 });
    const wallet = (await p.getByTestId("address").textContent())!.trim() as Address;
    return { ctx, p, wallet };
  }));
  for (const b of buyers) await sendQie(b.wallet, "500");
  for (const b of buyers) {
    await expect(b.p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
    await b.p.getByRole("link", { name: "Back to pay" }).click();
    await expect(b.p.getByRole("button", { name: /Smile to pay/ })).toBeEnabled();
  }
  const had = await Promise.all(buyers.map((b) => pub.getBalance({ address: b.wallet })));
  await Promise.all(buyers.map((b) => b.p.getByRole("button", { name: /Smile to pay/ }).click()));
  const outcome = await Promise.all(buyers.map(async (b) => {
    const paid = b.p.waitForURL(/\/app\/deals/, { timeout: 120_000 }).then(() => "paid" as const);
    const refused = b.p.locator("p[role=alert]").filter({ hasText: /just taken|no longer open/ }).waitFor({ timeout: 120_000 }).then(() => "refused" as const);
    return Promise.race([paid, refused]);
  }));
  expect(outcome.sort()).toEqual(["paid", "refused"]);
  const loser = buyers[outcome.indexOf("refused") === -1 ? 0 : outcome.indexOf("refused")];
  void loser;
  const after = await Promise.all(buyers.map((b) => pub.getBalance({ address: b.wallet })));
  // exactly one of them paid
  expect(after.filter((a, i) => a === had[i]).length).toBe(1);
  await Promise.all(buyers.map((b) => b.ctx.close()));
});
