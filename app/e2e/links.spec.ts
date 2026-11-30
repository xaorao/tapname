import { type Address, createTestClient, http, parseAbi, parseEther } from "viem";
import { RPC, TESTNET, addPasskeyDevice, chain, deployment, expect, pub, sendQie, test, testnetRegisterName, testnetTransferName, uniqueHandle } from "./helpers";

const anvil = createTestClient({ chain, mode: "anvil", transport: http(RPC) });
const zoneAbi = parseAbi([
  "function domainOwnerByName(string name, string tld) view returns (address)",
  "function transferFrom(address from, address to, uint256 id)",
]);

async function signUp(page: import("@playwright/test").Page, handle: string): Promise<Address> {
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  return page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet) as Promise<Address>;
}

test("a money link pays someone who has no account, once, and can be taken back", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(200_000);
  await addPasskeyDevice(context, page);
  const sender = await signUp(page, uniqueHandle("giver"));
  await sendQie(sender, "100");

  // make a $2 link
  await page.goto("/send");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("button", { name: "2", exact: true }).click();
  // the $2 the sender chose, in QIE, once the price is in
  await expect.poll(async () => BigInt((await page.getByTestId("amount-note").getAttribute("data-wei")) ?? "0")).toBeGreaterThan(0n);
  const chosen = BigInt((await page.getByTestId("amount-note").getAttribute("data-wei"))!);
  await page.getByRole("button", { name: /Make a \$2 link/ }).click();
  const link = (await page.getByTestId("money-link").textContent({ timeout: 60_000 }))!;
  expect(link).toMatch(/\/c#[0-9a-f]{64}$/);
  await shot("30-link-made");
  // the key lives after the "#": our server was never sent it
  const linkAddress = await page.evaluate(() => JSON.parse(localStorage.getItem("tn.links")!)[0].address as string);
  const waiting = await pub.getBalance({ address: linkAddress as Address });
  expect(waiting > 0n).toBe(true);

  // a stranger with no account opens it and collects with a new passkey
  const c2 = await browser.newContext({ ...info.project.use });
  const friend = await c2.newPage();
  await addPasskeyDevice(c2, friend);
  await friend.goto(link);
  await expect(friend.getByRole("heading", { name: /Someone sent you/ })).toBeVisible();
  await friend.screenshot({ path: `e2e/shots/${info.project.name}/31-collect.png`, fullPage: true });
  await friend.getByRole("button", { name: "Collect with Face ID" }).click();
  await expect(friend.getByRole("heading", { name: "It is yours!" })).toBeVisible({ timeout: 60_000 });
  const friendWallet = (await friend.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as Address;
  const got = await pub.getBalance({ address: friendWallet });
  // the whole amount the sender chose: the link's network fee was added on top when it was made
  expect(got >= chosen).toBe(true);
  expect(await pub.getBalance({ address: linkAddress as Address })).toBeLessThan(parseEther("0.001"));
  await friend.screenshot({ path: `e2e/shots/${info.project.name}/32-collected.png`, fullPage: true });

  // the same link, opened again by anyone, has nothing left
  const c3 = await browser.newContext({ ...info.project.use });
  const late = await c3.newPage();
  await late.goto(link);
  await expect(late.getByRole("heading", { name: "Nothing is waiting here" })).toBeVisible();
  // a link with a damaged key is refused plainly
  await late.goto("/c#nothex");
  await expect(late.getByRole("heading", { name: "This link is not complete" })).toBeVisible();
  await c2.close();
  await c3.close();

  // the sender makes another link and takes it back
  await page.goto("/send");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: /Make a \$3 link/ }).click();
  await expect(page.getByTestId("money-link")).toBeVisible({ timeout: 60_000 });
  const before = await pub.getBalance({ address: sender });
  await expect(page.getByTestId("open-link")).toHaveCount(1);
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByTestId("open-link")).toHaveCount(0, { timeout: 60_000 });
  expect((await pub.getBalance({ address: sender })) > before).toBe(true);
});

test("a page takes a .qie name only when its account owns that name on the chain", async ({ page, context, problems, expected, shot }) => {
  void problems;
  // this test asks for a name it does not own (409) and opens a handle that no longer exists (404), on purpose
  expected.push(/status of 409/, /status of 404/);
  test.setTimeout(200_000);
  // On testnet the name is a fresh one in the stand-in registry, held by the test's own funded account.
  const NAME = TESTNET ? `nm${Date.now().toString(36)}` : "testqa";
  if (TESTNET) await testnetRegisterName(NAME);
  const owner = await pub.readContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "domainOwnerByName", args: [NAME, "qie"] });
  if (TESTNET) expect(owner, "the name registered on the testnet registry").not.toBe("0x0000000000000000000000000000000000000000");
  test.skip(owner === "0x0000000000000000000000000000000000000000", "the fixture name does not exist on this fork");

  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("namer");
  const wallet = await signUp(page, handle);
  test.skip(owner.toLowerCase() === wallet.toLowerCase(), "name already moved in an earlier run");

  // not the owner: refused
  await page.goto("/app/keys");
  await page.getByPlaceholder("yourname").fill(NAME);
  await page.getByRole("button", { name: "Use it" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("belongs to another address");
  await page.goto(`/${handle}`);
  await expect(page.getByText("real name")).toHaveCount(0);

  // the real owner moves the name to this account (done here by acting as that owner on the local chain)
  if (TESTNET) await testnetTransferName(NAME, wallet);
  else {
    const id = BigInt((await import("viem")).keccak256((await import("viem")).encodePacked(["string", "string"], ["qie", NAME])));
    await anvil.impersonateAccount({ address: owner });
    await anvil.setBalance({ address: owner, value: (await pub.getBalance({ address: owner })) + parseEther("1") });
    const { createWalletClient } = await import("viem");
    const asOwner = createWalletClient({ chain, transport: http(RPC), account: owner });
    const hash = await asOwner.writeContract({ address: deployment.zone as Address, abi: zoneAbi, functionName: "transferFrom", args: [owner, wallet, id] });
    await pub.waitForTransactionReceipt({ hash });
    await anvil.stopImpersonatingAccount({ address: owner });
  }

  await page.goto("/app/keys");
  await page.getByPlaceholder("yourname").fill(NAME);
  await page.getByRole("button", { name: "Use it" }).click();
  await expect(page.getByText(`Your page is now ${NAME}.qie`)).toBeVisible({ timeout: 30_000 });
  await shot("33-name-linked");

  // both addresses now show the same page with the real-name mark, and the old handle is gone
  await page.goto(`/${NAME}`);
  await expect(page.getByText(`${NAME}.qie · real name`)).toBeVisible();
  await page.goto(`/${NAME}.qie`);
  await expect(page.getByText(`${NAME}.qie · real name`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit my page" })).toBeVisible();
  expect((await page.goto(`/${handle}`))!.status()).toBe(404);
});
