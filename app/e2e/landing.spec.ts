import { type Address, parseAbi } from "viem";
import { deployment, expect, pub, test } from "./helpers";

const receiptsAbi = parseAbi(["function count() view returns (uint256)"]);

/** The front page and the proof page say only what the chain says, and their boxes go where they promise. */
test("landing: live numbers match the chain, both name boxes work, and the proof page's attacks are refused", async ({ page, problems, shot }) => {
  void problems;
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pay anyone by name, with your face." })).toBeVisible();
  // the count on the page is the count on the chain (the page may be up to half a minute behind)
  const shown = Number((await page.getByTestId("live-receipts").textContent())!.replace(/,/g, ""));
  const onChain = Number(await pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "count" }));
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThanOrEqual(onChain);
  await expect(page.getByTestId("live-held")).toHaveText("0 QIE");
  // a copy of the chain must never be passed off as the real one
  await expect(page.getByText("Live on QIE mainnet")).toHaveCount(0);
  await expect(page.getByText(/Running on (a test copy of QIE mainnet|QIE testnet)/)).toBeVisible();
  await expect(page.getByText("working name")).toHaveCount(0);
  await shot("280-landing");

  // "who do you want to pay": any real name opens its pay page
  await page.getByPlaceholder("anish.qie").fill("anish.qie");
  await page.getByRole("button", { name: "Open their page" }).click();
  await expect(page).toHaveURL(/\/anish\.qie$/);
  await expect(page.getByText("anish.qie · real name")).toBeVisible();

  // "claim it" carries the typed name into the first step
  await page.goto("/");
  await page.getByPlaceholder("yourname").first().fill("my-cat-page");
  await page.getByRole("button", { name: "Claim it" }).click();
  await expect(page).toHaveURL(/\/start\?name=my-cat-page/);
  await expect(page.getByLabel("Pick your name")).toHaveValue("my-cat-page");

  // the proof page tries three attacks as it loads; each must be refused, with the reason where the contract gives one
  await page.goto("/proof");
  const results = page.getByTestId("attempt-result");
  await expect(results).toHaveCount(3);
  await expect(results.nth(0)).toHaveText("refused: PayeeChanged");
  await expect(results.nth(1)).toHaveText("refused: OnlyRouter");
  await expect(results.nth(2)).toHaveText("refused: no such function");
  await expect(page.getByText("NOT refused")).toHaveCount(0);
  await shot("281-proof-attempts");

  // reading pages have a way back
  await page.getByRole("link", { name: "Good to know" }).last().click();
  await expect(page).toHaveURL(/\/limits/);
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);

  // a newcomer who opens the app is asked to sign in or claim a name, not welcomed "back"
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Welcome back")).toHaveCount(0);
});

test("tapping the picture of the demo page opens the real demo page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open our demo page" }).click();
  await expect(page).toHaveURL(/\/momo$|\/[a-z0-9]+$/);
});
