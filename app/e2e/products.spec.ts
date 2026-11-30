import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Selling: a creator lists a file and a private text; a buyer pays and gets them at once. Before paying, nothing
 * of the goods can be reached: not in the page, not through the API, not by the file's own address.
 */
test("a creator sells a file and a text; only the buyer can open them", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  expected.push(/status of 40[13]/); // the refusals this test provokes on purpose
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("shop");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  // a file for $4
  const FILE = "these are the sleepy cats, 24 of them\n".repeat(50);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Sleepy Cats sticker pack");
  await page.getByLabel("What it is").fill("24 stickers in six moods.");
  await page.getByLabel("Small print (optional)").fill("PNG and print file");
  await expect(page.getByText("Nothing is attached yet.")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "sleepy-cats.txt", mimeType: "text/plain", buffer: Buffer.from(FILE) });
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Attached: sleepy-cats.txt")).toBeVisible();
  await shot("50-product-editor");

  // a private text for $2
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("My ramen recipe");
  await page.getByLabel("Price in dollars").fill("2");
  await page.getByLabel("Price in dollars").blur();
  await page.getByRole("radio", { name: "Some text" }).click();
  await page.getByLabel("Text for buyers").fill("SECRET-RECIPE: miso, butter, corn");
  await page.getByRole("button", { name: "Save what buyers get" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");

  // ── a visitor ──
  const bc = await browser.newContext({ ...info.project.use });
  const buyer = await bc.newPage();
  const refusals: string[] = [];
  buyer.on("pageerror", (e) => refusals.push(e.message));
  await addPasskeyDevice(bc, buyer);
  const res = await buyer.goto(`/${handle}`);
  expect(await res!.text()).not.toContain("SECRET-RECIPE"); // the goods are not hidden in the page
  await expect(buyer.getByRole("link", { name: /Sleepy Cats sticker pack/ })).toContainText("$4");
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/51-page-products.png`, fullPage: true });
  await buyer.getByRole("link", { name: /Sleepy Cats sticker pack/ }).click();
  await expect(buyer.getByTestId("price")).toHaveText("$4");
  await expect(buyer.getByText("be the first to buy")).toBeVisible();
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/52-product.png`, fullPage: true });

  const ownerWallet = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet);
  const ids = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.filter((b: { type: string }) => b.type === "product").map((b: { id: string }) => b.id));
  const [fileBlock, textBlock] = ids as string[];
  const fileId = await page.evaluate(async ([o, b]) => (await (await fetch(`/api/products?owner=${o}&block=${b}`)).json()).file.id, [ownerWallet, fileBlock]);

  // before paying: the API gives nothing away and the file's own address refuses, signed out
  const probe = (p: typeof buyer) =>
    p.evaluate(
      async ([o, fb, tb, fid]) => {
        const file = await fetch(`/api/files/${fid}?owner=${o}&block=${fb}`);
        const wrongBlock = await fetch(`/api/files/${fid}?owner=${o}&block=${tb}`);
        const text = await (await fetch(`/api/products?owner=${o}&block=${tb}`)).json();
        return { file: file.status, wrongBlock: wrongBlock.status, secret: text.secret ?? null, allowed: text.access.allowed };
      },
      [ownerWallet, fileBlock, textBlock, fileId] as string[],
    );
  expect(await probe(buyer)).toEqual({ file: 401, wrongBlock: 404, secret: null, allowed: false });

  // a link that asks for less than the price still charges the price
  await buyer.goto(`/${handle}/pay?block=${fileBlock}&amount=50`);
  await expect(buyer.getByRole("button", { name: /Smile to pay \$4\.00/ })).toBeVisible();
  await expect(buyer.getByRole("group", { name: "Amount" })).toHaveCount(0);

  // buy the file
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer).toHaveURL(/\/add-money/);
  await sendQie((await buyer.getByTestId("address").textContent())!.trim() as `0x${string}`, "200");
  await expect(buyer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  // signed in now, but still not a buyer: refused, with a different answer
  expect(await probe(buyer)).toEqual({ file: 403, wrongBlock: 404, secret: null, allowed: false });
  await buyer.getByRole("link", { name: "Back to pay" }).click();
  await expect(buyer.getByRole("heading", { name: "Sleepy Cats sticker pack" })).toBeVisible();
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/53-bought.png`, fullPage: true });
  // the answer is slow to come: the buyer is told it is being checked, and is never offered it to buy again
  let release!: () => void;
  const answered = new Promise<void>((r) => (release = r));
  await buyer.route("**/api/products?**", async (route) => {
    await answered;
    await route.continue();
  });
  await buyer.getByRole("link", { name: "Open what you bought" }).click();
  await expect(buyer.getByTestId("access-checking")).toBeVisible();
  await expect(buyer.getByRole("link", { name: /^Buy (for|from)/ })).toHaveCount(0);
  release();
  await expect(buyer.getByTestId("unlocked")).toContainText("You bought this. It is yours.");
  await buyer.unrouteAll({ behavior: "wait" });
  await buyer.screenshot({ path: `e2e/shots/${info.project.name}/54-unlocked.png`, fullPage: true });

  // the download is the creator's file, byte for byte
  const [download] = await Promise.all([buyer.waitForEvent("download"), buyer.getByRole("link", { name: /Download sleepy-cats.txt/ }).click()]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  expect(Buffer.concat(chunks).toString()).toBe(FILE);

  // buying the file did not unlock the other product
  const after = await probe(buyer);
  expect(after.file).toBe(200);
  expect(after.secret).toBeNull();
  expect(after.allowed).toBe(false);

  // buy the text; it appears, and only now
  await buyer.goto(`/${handle}/p/${textBlock}`);
  await expect(buyer.getByText("SECRET-RECIPE")).toHaveCount(0);
  await buyer.getByRole("link", { name: "Buy for $2" }).click();
  await buyer.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(buyer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await buyer.getByRole("link", { name: "Open what you bought" }).click();
  await expect(buyer.getByTestId("secret")).toHaveText("SECRET-RECIPE: miso, butter, corn");
  await expect(buyer.getByText("1 buyer")).toBeVisible();

  // the creator sees both sales
  await page.goto("/app/money");
  await expect(page.getByText("2 payments ever")).toBeVisible({ timeout: 20_000 });
  expect(refusals).toEqual([]);
  await bc.close();
});
