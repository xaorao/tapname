import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Leaving. A creator cannot delete their page while a buyer's money is still held for it; once it has settled, they
 * delete it by typing its name, and the page, its files and its notes are gone from every door, the name is free for
 * someone else, and the creator can still sign in to their money.
 */
test("leaving: refused while money is held, then the page and its data are really gone and the money stays", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 40[1349]/);
  test.setTimeout(360_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("bye");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a file for sale, and a paid question
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Goodbye zine");
  await page.locator("input[type=file]").setInputFiles({ name: "zine.txt", mimeType: "text/plain", buffer: Buffer.from("ZINE-BYTES") });
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Ask me/ }).click();
  await page.getByLabel("Title").fill("Ask me anything");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await expect.poll(async () => page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.map((b: { title: string }) => b.title).join("|")), { timeout: 20_000 }).toMatch(/Goodbye zine.*Ask me anything|Ask me anything.*Goodbye zine/);
  const me = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account);
  const block = (t: string) => me.page.blocks.find((b: { title: string }) => b.title === t).id as string;
  const fileId = await page.evaluate(async ([o, b]) => (await (await fetch(`/api/products?owner=${o}&block=${b}`)).json()).file.id, [me.wallet, block("Goodbye zine")]);

  // a buyer asks a question: the money is held
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  await addPasskeyDevice(bc, buyer);
  await buyer.goto(`/${handle}/ask/${block("Ask me anything")}`);
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer).toHaveURL(/\/add-money/, { timeout: 60_000 });
  await sendQie((await buyer.getByTestId("address").textContent())!.trim() as `0x${string}`, "100");
  await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await buyer.getByRole("link", { name: "Back to pay" }).click();
  await buyer.getByLabel("Your question").fill("Will you come back?");
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer).toHaveURL(/\/app\/deals\?opened=1/, { timeout: 60_000 });

  // the creator tries to leave: not while the buyer's money is held
  await page.goto("/app/keys");
  await page.getByTestId("leave-open").click();
  await expect(page.getByTestId("leave-waiting")).toContainText("held payment");
  await expect(page.getByRole("button", { name: new RegExp(`Delete ${handle} for good`) })).toHaveCount(0);
  await shot("leave-refused");
  const forced = await page.evaluate(async (h) => (await fetch("/api/account/leave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: h }) })).status, handle);
  expect(forced, "the server refuses too, not only the screen").toBe(409);

  // the creator answers, the buyer releases: nothing is held any more
  await page.goto("/app/deals");
  await page.getByLabel("Your answer").fill("Yes, in spring.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Sent. You are paid when they open it.")).toBeVisible();
  await buyer.goto("/app/deals");
  await buyer.getByRole("button", { name: /Release .* and read it/ }).click();
  await expect(buyer.getByText("Yes, in spring.")).toBeVisible({ timeout: 60_000 });

  // a stranger cannot delete it
  const sc = await browser.newContext();
  const stranger = await sc.newPage();
  await stranger.goto("/");
  expect(await stranger.evaluate(async (h) => (await fetch("/api/account/leave", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: h }) })).status, handle)).toBe(401);

  // the wrong name deletes nothing; the right one deletes it
  await page.goto("/app/keys");
  await page.getByTestId("leave-open").click();
  const box = page.getByPlaceholder(`Type ${handle} to confirm`);
  await box.fill(handle + "x");
  await expect(page.getByRole("button", { name: `Delete ${handle} for good` })).toBeDisabled();
  await shot("leave-confirm");
  await box.fill(handle);
  await page.getByRole("button", { name: `Delete ${handle} for good` }).click();
  await expect(page.getByTestId("page-deleted")).toContainText("money are still yours");
  await shot("leave-done");

  // gone from every door
  const res = await stranger.goto(`/${handle}`);
  expect(res!.status()).toBe(404);
  await expect(stranger.getByRole("heading", { name: "Nothing lives here" })).toBeVisible();
  const doors = await stranger.evaluate(
    async ([h, o, b, f]) => ({
      name: (await fetch(`/api/v1/names/${h}`)).status,
      file: (await fetch(`/api/files/${f}?owner=${o}&block=${b}`)).status,
      products: (await fetch(`/api/products?owner=${o}&block=${b}`)).status,
    }),
    [handle, me.wallet, block("Goodbye zine"), fileId] as string[],
  );
  expect(doors.file).toBe(404);
  expect(doors.products).toBeGreaterThanOrEqual(400);
  const nameRow = await stranger.evaluate(async (h) => (await (await fetch(`/api/v1/names/${h}`)).json()).hasPage, handle);
  expect(nameRow ?? false).toBe(false);

  // the name is free for someone else
  await stranger.goto(`/start?name=${handle}`);
  await expect(stranger.getByText("Someone already has this one.")).toHaveCount(0);
  await expect(stranger.getByRole("button", { name: "Claim it with Face ID" })).toBeEnabled();

  // the creator still has their account and the money they were paid
  await page.goto("/app/money");
  await expect(page.getByText(/In your account now/)).toBeVisible();
  await page.goto("/send");
  await expect(page.getByRole("button", { name: "Send everything" })).toBeVisible();
  await sc.close();
  await bc.close();
});
