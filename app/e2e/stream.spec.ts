import type { Page } from "@playwright/test";
import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Paying over time, on the real clock: a one-minute stream is taken in part by the receiver and finished off
 * by itself; an hour-long stream is stopped, and the receiver keeps only what was earned.
 */
test("streams: earned money can be taken, the rest arrives by itself, and a stopped stream returns the remainder", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 401/);
  void shot;
  test.setTimeout(420_000);
  const claim = async (p: Page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    return p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string) as Promise<Address>;
  };
  const person = async (name: string) => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    const handle = uniqueHandle(name);
    return { c, p, handle, wallet: await claim(p, handle) };
  };
  const ann = await person("ann");
  const bob = await person("bob");
  await addPasskeyDevice(context, page);
  const me = uniqueHandle("boss");
  const sender = await claim(page, me);
  await sendQie(sender, "600");
  const streamsOf = (p: Page) => p.evaluate(async () => (await (await fetch("/api/streams")).json()).streams as { id: number; total: string; paid: string; stopped: boolean; side: string }[]);

  // a one-minute stream to Ann
  await page.goto("/send");
  await page.getByRole("link", { name: "Pay someone over time" }).click();
  const start = async (to: string, dollars: string, length: string, unit: string) => {
    await page.getByLabel("Pay to").fill(to);
    await expect(page.getByTestId("stream-to")).toContainText(to);
    await page.getByLabel("Dollars in all").fill(dollars);
    await page.getByLabel("Length").fill(length);
    await page.getByLabel("Unit of time").selectOption(unit);
    await page.getByRole("button", { name: /^Smile to start/ }).click();
    await expect(page.getByText("The stream has started.")).toBeVisible({ timeout: 40_000 });
  };
  // the least is $0.50, as for any payment
  await expect(page).toHaveURL(/\/send\/stream/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Pay to").fill(ann.handle);
  await expect(page.getByTestId("stream-to")).toContainText(ann.handle);
  await page.getByLabel("Dollars in all").fill("0.40");
  await page.getByLabel("Length").fill("1");
  await expect(page.getByText("The amount must be from $0.50 to $500, the same as any payment.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Smile to start/ })).toHaveCount(0);
  await page.getByLabel("Dollars in all").fill("0.50");
  await expect(page.getByRole("button", { name: /^Smile to start \$0\.50/ })).toBeEnabled();
  const annBefore = await pub.getBalance({ address: ann.wallet });
  await start(ann.handle, "5", "1", "minutes");
  await expect(page.locator('[data-testid="stream"][data-side="sending"]')).toHaveCount(1);
  // and an hour-long one to Bob, which will be stopped
  const bobBefore = await pub.getBalance({ address: bob.wallet });
  await start(bob.handle, "10", "60", "minutes");
  await expect(page.locator('[data-testid="stream"][data-side="sending"]')).toHaveCount(2);
  await page.screenshot({ path: `e2e/shots/${info.project.name}/230-streams.png`, fullPage: true });
  const senderAfterOpening = await pub.getBalance({ address: sender });

  // Ann sees it flowing and takes what is earned so far
  await ann.p.goto("/send/stream");
  await expect(ann.p.getByTestId("stream")).toHaveAttribute("data-side", "receiving");
  await expect(ann.p.getByTestId("stream")).toContainText(`From ${me}`);
  await ann.p.getByRole("button", { name: "Take what is earned" }).click({ timeout: 30_000 });
  await expect(ann.p.getByText("Taken. It is in your pocket.")).toBeVisible({ timeout: 40_000 });
  const annTook = (await pub.getBalance({ address: ann.wallet })) - annBefore;
  const annStream = (await streamsOf(ann.p))[0];
  expect(annTook).toBeGreaterThan(0n);
  expect(annTook).toBeLessThan(BigInt(annStream.total));
  await ann.p.screenshot({ path: `e2e/shots/${info.project.name}/231-stream-receiving.png`, fullPage: true });
  // each payout is an ordinary receipt
  await ann.p.goto(`/${ann.handle}/ledger`);
  await expect(ann.p.getByTestId("ledger-row")).toHaveCount(1);

  // the sender stops Bob's stream: Bob keeps the little that was earned, the rest comes back
  await page.getByRole("button", { name: `Stop the stream to ${bob.handle}` }).click();
  await expect(page.getByText("Stopped. The rest is back in your pocket.")).toBeVisible({ timeout: 40_000 });
  const bobStream = (await streamsOf(bob.p))[0];
  expect(bobStream.stopped).toBe(true);
  const bobGot = (await pub.getBalance({ address: bob.wallet })) - bobBefore;
  const earned = BigInt(bobStream.total); // after a stop, the total is what was earned
  expect(earned).toBeGreaterThan(0n);
  expect(bobGot).toBe(earned - earned / 100n);
  expect(BigInt(bobStream.paid)).toBe(earned);
  // the sender got back everything that was not earned: the hour-long stream's amount less what Bob earned
  const hourTotal = (await pub.getBalance({ address: sender })) - senderAfterOpening + earned;
  expect(hourTotal).toBeGreaterThan(earned * 50n); // stopped within about a minute of an hour-long stream
  await bob.p.goto("/send/stream");
  await expect(bob.p.getByTestId("stream")).toContainText("stopped");
  await expect(bob.p.getByRole("button", { name: /Stop/ })).toHaveCount(0);
  await expect(bob.p.getByRole("button", { name: "Take what is earned" })).toHaveCount(0);

  // the one-minute stream ends, and the rest reaches Ann without anyone pressing anything
  await ann.p.goto("/send/stream");
  await expect(ann.p.getByTestId("stream")).toHaveAttribute("data-over", "true", { timeout: 120_000 });
  await expect.poll(async () => { const s = (await streamsOf(ann.p))[0]; return s.paid === s.total; }, { timeout: 90_000, intervals: [3000] }).toBe(true);
  const total = BigInt(annStream.total);
  const annGot = (await pub.getBalance({ address: ann.wallet })) - annBefore;
  // Paid in a few pieces. The 1% is rounded down on each piece, in the receiver's favour, so she has 99% of the
  // whole plus at most one wei per payout, and never less.
  expect(annGot - (total - total / 100n)).toBeGreaterThanOrEqual(0n);
  expect(annGot - (total - total / 100n)).toBeLessThanOrEqual(10n);
  await expect(ann.p.getByTestId("stream")).toContainText("finished", { timeout: 20_000 });
  await ann.p.screenshot({ path: `e2e/shots/${info.project.name}/232-stream-finished.png`, fullPage: true });
  // nobody sees streams that are not theirs
  const sc = await browser.newContext({ ...info.project.use });
  expect((await sc.request.get("/api/streams")).status()).toBe(401);
  await sc.close();
  expect((await streamsOf(bob.p)).length).toBe(1);
  await ann.c.close();
  await bob.c.close();
});
