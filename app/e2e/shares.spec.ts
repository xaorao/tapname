import { parseEther } from "viem";
import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

type Page = import("@playwright/test").Page;
const walletOf = (p: Page) => p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet) as Promise<Address>;

async function join(p: Page, handle: string) {
  await p.goto(`/start?name=${handle}`);
  await p.getByRole("button", { name: "Claim it with Face ID" }).click();
  await p.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  return walletOf(p);
}

/**
 * A sale shared in the same payment: 20% to a collaborator and 10% to whoever sent the buyer.
 * The amounts are read from each account's balance on the chain, not from our screens.
 */
test("a sale is split with a collaborator and an affiliate inside the buyer's payment", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(300_000);
  const mk = async () => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    return { c, p };
  };
  const editorHandle = uniqueHandle("editor");
  const affHandle = uniqueHandle("friend");
  const ed = await mk();
  const editor = await join(ed.p, editorHandle);
  const af = await mk();
  const affiliate = await join(af.p, affHandle);

  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("zine");
  const creator = await join(page, handle);

  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Product/ }).click();
  await page.getByLabel("Title").fill("Our zine");
  await page.getByLabel("Price in dollars").fill("10");
  await page.getByLabel("Price in dollars").blur();
  await page.getByRole("radio", { name: "Some text" }).click();
  await page.getByLabel("Text for buyers").fill("the zine text");
  await page.getByRole("button", { name: "Save what buyers get" }).click();
  await expect(page.getByText("Saved. Buyers get this the moment they pay.")).toBeVisible({ timeout: 30_000 });

  // share 20% with the editor by name, 10% with whoever refers a buyer
  await page.getByLabel("Share with (a name or address)").fill("nobody-has-this-name-xyz");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Nobody found with that name.")).toBeVisible();
  await page.getByLabel("Share with (a name or address)").fill(editorHandle);
  await page.getByLabel("Their share in percent").fill("20");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("share-row")).toContainText(`${editorHandle} gets 20%`);
  await page.getByLabel("Affiliate share in percent").fill("10");
  await expect(page.getByText("You keep 70% of each sale after the 1% fee.")).toBeVisible();
  await page.getByRole("button", { name: "Save shares on the chain" }).click();
  await expect(page.getByText("Saved on the chain.")).toBeVisible({ timeout: 60_000 });
  await shot("100-shares");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "product").id);

  // the affiliate finds their link on the product page
  await af.p.goto(`/${handle}/p/${blockId}`);
  await expect(af.p.getByTestId("affiliate")).toContainText("Earn 10% of each sale you send here.");

  // a buyer arrives through the affiliate's link and pays $10
  const b = await mk();
  await b.p.goto(`/${handle}/p/${blockId}?via=${affHandle}`);
  await b.p.getByRole("link", { name: "Buy for $10" }).click();
  await expect(b.p).toHaveURL(new RegExp(`via=${affHandle}`));
  await b.p.getByRole("button", { name: /Smile to pay \$10\.00/ }).click();
  await expect(b.p).toHaveURL(/\/add-money/);
  await sendQie((await b.p.getByTestId("address").textContent())!.trim() as Address, "300");
  await expect(b.p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await b.p.getByRole("link", { name: "Back to pay" }).click();
  await expect(b.p).toHaveURL(new RegExp(`via=${affHandle}`)); // the referrer survived the detour
  const before = { creator: await pub.getBalance({ address: creator }), editor: await pub.getBalance({ address: editor }), affiliate: await pub.getBalance({ address: affiliate }) };
  await b.p.getByRole("button", { name: /Smile to pay \$10\.00/ }).click();
  await expect(b.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });

  // the chain: 1% fee, then 10% and 20% of the rest, then the creator
  const paid = parseEther((await b.p.getByTestId("amount").textContent())!.match(/([0-9.,]+) QIE/)![1].replace(/,/g, ""));
  const net = paid - paid / 100n;
  expect((await pub.getBalance({ address: affiliate })) - before.affiliate).toBe(net / 10n);
  expect((await pub.getBalance({ address: editor })) - before.editor).toBe(net / 5n);
  expect((await pub.getBalance({ address: creator })) - before.creator).toBe(net - net / 10n - net / 5n);

  // the receipt says who got what
  await expect(b.p.getByTestId("share")).toHaveCount(2);
  await expect(b.p.getByText(`Referred by ${affHandle}`)).toBeVisible();
  await expect(b.p.getByText(`Shared with ${editorHandle}`)).toBeVisible();
  await b.p.screenshot({ path: `e2e/shots/${info.project.name}/101-receipt-shares.png`, fullPage: true });
  // and the buyer got what they paid for
  await b.p.getByRole("link", { name: "Open what you bought" }).click();
  await expect(b.p.getByTestId("secret")).toHaveText("the zine text");

  // a buyer who names the seller as the referrer changes nothing: the seller is not their own affiliate
  const b2 = await mk();
  await b2.p.goto(`/${handle}/pay?block=${blockId}&via=${handle}`);
  await b2.p.getByRole("button", { name: /Smile to pay \$10\.00/ }).click();
  await expect(b2.p).toHaveURL(/\/add-money/);
  const back = decodeURIComponent(b2.p.url());
  expect(back).not.toContain("via=");
  for (const x of [ed, af, b, b2]) await x.c.close();
});
