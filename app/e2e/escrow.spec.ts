import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle, deployment } from "./helpers";

/**
 * Money held in escrow: a booking that the buyer cancels in time, and a paid question whose answer the buyer
 * cannot read until they release the payment. Each step is checked against the escrow contract's own balance.
 */
test("a booking and a paid question, settled through escrow", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 403/); // the buyer's attempt to fetch the file before paying
  test.setTimeout(300_000);
  const escrow = deployment.escrow as Address;
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("book");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a session, offered at one time three days from now
  const slot = new Date(Date.now() + 3 * 86400_000);
  slot.setMinutes(0, 0, 0);
  const local = new Date(slot.getTime() - slot.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Booking/ }).click();
  await page.getByLabel("Title").fill("Doodle your pet with me");
  await expect(page.getByText("No times yet.")).toBeVisible();
  // a time twenty minutes away could never be booked: it is refused, with the reason
  const soon = new Date(Date.now() + 20 * 60_000);
  await page.getByLabel("A time you offer").fill(new Date(soon.getTime() - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Add time" }).click();
  await expect(page.getByText("Pick a time at least an hour from now.")).toBeVisible();
  await expect(page.getByText("No times yet.")).toBeVisible();
  await page.getByLabel("A time you offer").fill(local);
  await page.getByRole("button", { name: "Add time" }).click();
  await expect(page.getByText("No times yet.")).toHaveCount(0);
  // a paid question
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Ask me/ }).click();
  await page.getByLabel("Title").fill("Ask me about drawing cats");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("90-escrow-builder");
  const ids = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { id: string; title: string }) => [b.title, b.id]))) as [string, string][];
  const id = (t: string) => ids.find(([title]) => title === t)![1];
  const creator = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as Address;

  // ── the buyer books the session ──
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/${handle}/book/${id("Doodle your pet with me")}`);
  await expect(buyer.getByTestId("slot")).toHaveCount(1);
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/91-book.png`, fullPage: true });
  await buyer.getByTestId("slot").click();
  await expect(buyer.getByText("Your money waits in a locked box")).toBeVisible();
  await expect(buyer.getByText("You can cancel for a full refund until 24 hours before the start.")).toBeVisible();
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/92-book-pay.png`, fullPage: true });
  await buyer.getByRole("button", { name: /Smile to pay \$18\.00/ }).click();
  await expect(buyer).toHaveURL(/\/add-money/);
  const buyerWallet = (await buyer.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(buyerWallet, "500");
  await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await buyer.getByRole("link", { name: "Back to pay" }).click();
  await expect(buyer.getByText("Your money waits in a locked box")).toBeVisible(); // came back to the same time
  const before = await pub.getBalance({ address: escrow });
  const creatorBefore = await pub.getBalance({ address: creator });
  await buyer.getByRole("button", { name: /Smile to pay \$18\.00/ }).click();
  await expect(buyer).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await expect(buyer.getByTestId("deal")).toContainText("held in escrow");
  const held = (await pub.getBalance({ address: escrow })) - before;
  expect(held > 0n).toBe(true); // the money is in the contract, not with the creator
  expect(await pub.getBalance({ address: creator })).toBe(creatorBefore);
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/93-deal-held.png`, fullPage: true });

  // the time is no longer offered to anyone else
  const oc = await browser.newContext({ ...info.project.use });
  const other = await oc.newPage();
  await other.goto(`/${handle}/book/${id("Doodle your pet with me")}`);
  await expect(other.getByText("No times are open right now.")).toBeVisible();
  await oc.close();

  // the creator sees it and cannot collect yet
  await page.goto("/app/deals");
  await expect(page.getByTestId("deal")).toContainText("Doodle your pet with me");
  await expect(page.getByRole("button", { name: /Collect/ })).toHaveCount(0);
  await expect(page.getByText(/You can collect from/)).toBeVisible();
  await shot("94-deal-seller");

  // the buyer cancels in time and gets every wei back
  const buyerHeld = await pub.getBalance({ address: buyerWallet });
  await buyer.getByRole("button", { name: "Cancel and get my money back" }).click();
  await expect(buyer.getByTestId("deal")).toContainText("refunded", { timeout: 60_000 });
  expect((await pub.getBalance({ address: buyerWallet })) - buyerHeld).toBe(held);
  expect(await pub.getBalance({ address: escrow })).toBe(before);
  // and the time is offered again
  await buyer.goto(`/${handle}/book/${id("Doodle your pet with me")}`);
  await expect(buyer.getByTestId("slot")).toHaveCount(1);

  // ── a paid question ──
  await buyer.goto(`/${handle}/ask/${id("Ask me about drawing cats")}`);
  await buyer.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(buyer.locator("p[role=alert]")).toContainText("Write your message first."); // a question is required
  await buyer.getByLabel("Your question").fill("How do you draw sleepy eyes?");
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/95-ask.png`, fullPage: true });
  await buyer.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(buyer).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await expect(buyer.getByText("Waiting for an answer. 7 days left")).toBeVisible();

  // the creator reads the question and answers
  await page.goto("/app/deals");
  await expect(page.getByText("How do you draw sleepy eyes?")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Your answer").fill("ANSWER-TEXT two soft curves, like a smile turned over");
  await page.locator("input[type=file]").setInputFiles({ name: "ねむい目 🐱.txt", mimeType: "text/plain", buffer: Buffer.from("FILE-BYTES sleepy eyes guide") });
  await expect(page.getByText("Attached: ねむい目 🐱.txt (replace)")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Sent. You are paid when they open it.")).toBeVisible();
  const creatorBeforeAnswer = await pub.getBalance({ address: creator });

  // the buyer is told it is ready but cannot read it: not on the screen, not from the API
  await expect(buyer.getByText("Your answer is ready. Release the payment to read it.")).toBeVisible({ timeout: 20_000 });
  await expect(buyer.getByText("ANSWER-TEXT")).toHaveCount(0);
  const leak = await buyer.evaluate(async () => JSON.stringify(await (await fetch("/api/deals")).json()));
  expect(leak).not.toContain("ANSWER-TEXT");
  expect(leak).not.toContain("ねむい目 🐱.txt"); // not even the file's name before paying
  const dealId = JSON.parse(leak).buying[0].id as number;
  expect(await buyer.evaluate(async (d) => (await fetch(`/api/deals/file?deal=${d}`)).status, dealId)).toBe(403);
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/96-answer-ready.png`, fullPage: true });

  // releasing pays the creator and reveals the answer
  await buyer.getByRole("button", { name: /Release \$5\.00 and read it/ }).click();
  await expect(buyer.getByTestId("answer")).toContainText("ANSWER-TEXT two soft curves", { timeout: 60_000 });
  expect((await pub.getBalance({ address: creator })) > creatorBeforeAnswer).toBe(true);
  expect(await pub.getBalance({ address: escrow })).toBe(before);
  await expect(buyer.getByRole("link", { name: /Receipt No\./ })).toBeVisible();
  const [download] = await Promise.all([buyer.waitForEvent("download"), buyer.getByRole("link", { name: "Download ねむい目 🐱.txt" }).click()]);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  expect(Buffer.concat(chunks).toString()).toBe("FILE-BYTES sleepy eyes guide");
  expect(download.suggestedFilename()).toBe("ねむい目 🐱.txt"); // saved under its own name, whatever the script
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/97-answer-read.png`, fullPage: true });

  // a second question, which the creator declines: the buyer is refunded in full
  await buyer.goto(`/${handle}/ask/${id("Ask me about drawing cats")}`);
  await buyer.getByLabel("Your question").fill("Will you do my homework?");
  const beforeSecond = await pub.getBalance({ address: buyerWallet });
  await buyer.getByRole("button", { name: /Smile to pay \$5\.00/ }).click();
  await expect(buyer).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });
  await page.goto("/app/deals");
  await page.getByRole("button", { name: "Decline and refund" }).click();
  await expect(page.getByTestId("deal").first()).toContainText("refunded", { timeout: 60_000 });
  expect(await pub.getBalance({ address: buyerWallet })).toBe(beforeSecond);
  expect(await pub.getBalance({ address: escrow })).toBe(before);
  await bc.close();
});
