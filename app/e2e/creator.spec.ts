import type { Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

/**
 * A creator's whole first day: claim a name, build the page, share it, get paid by a fan in another browser,
 * thank them, add a spare key, pay someone by name, and sign back in. Each step is checked against the chain
 * or the public page, not only against the screen that made the change.
 */
test("a creator claims a page, is paid by a fan, and runs their account", async ({ page, context, browser, problems, shot }, info) => {
  void problems;
  test.setTimeout(200_000);
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("momo");

  // ── claim ──
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pay anyone by name");
  await shot("10-landing");
  await page.getByPlaceholder("yourname").first().fill(handle);
  await page.getByRole("button", { name: "Claim it", exact: true }).click();
  await expect(page).toHaveURL(/\/start\?name=/);
  await expect(page.getByText("free", { exact: true })).toBeVisible();
  await shot("11-claim");
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await expect(page.getByRole("heading", { name: "Your face is your key" })).toBeVisible();
  await shot("12-key");
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await expect(page.getByText("Your page is live.")).toBeVisible();

  // ── build ──
  await page.getByLabel("Your name").fill("Momo");
  await page.getByLabel("A line about you").fill("Tiny cats and big feelings.");
  await page.getByRole("button", { name: "Add a block" }).click();
  await shot("13-add-block");
  await page.getByRole("button", { name: /^Link/ }).click();
  await page.getByLabel("Title").fill("My sticker shop");
  await page.getByLabel("Web address").fill("https://example.com/stickers");
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Note/ }).click();
  await page.getByLabel("Title").fill("Commissions open");
  await page.getByLabel("Words").fill("Pet portraits, two a week.");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await expect(page.getByTestId("block")).toHaveCount(3);
  // a bad link is not saved, and says why
  await page.getByRole("button", { name: /^My sticker shop/ }).click();
  await page.getByLabel("Web address").fill("javascript:alert(1)");
  await expect(page.getByTestId("save-status")).toContainText("Not saved yet");
  await page.getByLabel("Web address").fill("https://example.com/stickers");
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  // move the note above the link, and hide nothing
  await page.getByRole("button", { name: "Move Commissions open up" }).click();
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  await shot("14-builder");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("heading", { name: "Momo", exact: true })).toBeVisible();
  await shot("15-preview");
  await page.getByRole("button", { name: "Keep editing" }).click();

  // ── look ──
  await page.getByRole("link", { name: "Look", exact: true }).click();
  await page.getByRole("radio", { name: /Matcha/ }).click();
  await shot("16-look");
  await page.getByRole("button", { name: "Wear this look" }).click();
  await expect(page.getByText("Your page is wearing it now.")).toBeVisible();

  // ── share ──
  await page.goto("/app/share");
  await expect(page.getByTestId("page-url")).toContainText(`/${handle}`);
  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  await shot("17-share");

  // ── the public page, as a stranger sees it ──
  const fanContext = await browser.newContext({ ...info.project.use });
  const fan = await fanContext.newPage();
  const fanProblems: string[] = [];
  fan.on("console", (m) => m.type() === "error" && fanProblems.push(m.text()));
  fan.on("pageerror", (e) => fanProblems.push(e.message));
  await addPasskeyDevice(fanContext, fan);
  await fan.goto(`/${handle}`);
  await expect(fan.getByRole("heading", { name: "Momo", exact: true })).toBeVisible();
  await expect(fan.locator("[data-theme='matcha']").first()).toBeVisible();
  await expect(fan.getByText("Tiny cats and big feelings.")).toBeVisible();
  const order = await fan.locator("h2, a.card").allTextContents();
  expect(order.findIndex((t) => t.includes("Commissions open"))).toBeLessThan(order.findIndex((t) => t.includes("My sticker shop")));
  await expect(fan.getByRole("link", { name: /My sticker shop/ })).toHaveAttribute("href", "https://example.com/stickers");
  await expect(fan.getByRole("link", { name: "Edit my page" })).toHaveCount(0);
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/18-public-page.png`, fullPage: true });

  // ── the fan pays $5 with a note ──
  await fan.getByRole("link", { name: "$5", exact: true }).click();
  await fan.getByLabel("Say something nice (optional)").fill("your cats got me through exams");
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan).toHaveURL(/\/add-money/);
  const fanWallet = (await fan.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(fanWallet, "200");
  await expect(fan.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await fan.getByRole("link", { name: "Back to pay" }).click();
  await expect(fan.getByRole("button", { name: "$5", exact: true })).toHaveAttribute("aria-pressed", "true");
  await fan.getByLabel("Say something nice (optional)").fill("your cats got me through exams");
  await fan.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(fan.getByText("your cats got me through exams")).toBeVisible();
  const receiptId = fan.url().match(/\/r\/([0-9]+)/)![1];
  expect(fanProblems, "the fan's console must stay clean").toEqual([]);

  // ── the creator sees the money and the note without refreshing ──
  await page.goto("/app/money");
  await expect(page.getByText("1 payment ever")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("your cats got me through exams")).toBeVisible();
  const creatorWallet = (await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet)) as Address;
  const onChain = await pub.getBalance({ address: creatorWallet });
  expect(onChain > 0n).toBe(true); // paid before the creator's account even exists on the chain
  expect(await pub.getCode({ address: creatorWallet })).toBeUndefined();
  await expect(page.getByTestId("balance")).not.toHaveText("…");
  await shot("19-money");

  // ── thank them on the wall ──
  await page.goto("/app/wall");
  await expect(page.getByTestId("wall-entry")).toHaveCount(1);
  await page.getByRole("button", { name: "Say thanks" }).click();
  await page.getByPlaceholder("Thank you so much!").fill("good luck!! you did it!!");
  await page.getByRole("button", { name: "Post thanks" }).click();
  await expect(page.getByText("You: good luck!! you did it!!")).toBeVisible();
  await shot("20-wall");
  await fan.goto(`/${handle}`);
  await expect(fan.getByText("your cats got me through exams")).toBeVisible();
  await expect(fan.getByText("good luck!! you did it!!")).toBeVisible();
  await expect(fan.getByText("1 payment received from 1 person")).toBeVisible();

  // ── nobody else can answer or edit ──
  const stranger = await fan.evaluate(async (id) => {
    const reply = await fetch("/api/wall", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receiptId: Number(id), reply: "hijacked" }) });
    const edit = await fetch("/api/pages", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ displayName: "x", bio: "", theme: "ichigo", blocks: [] }) });
    return { reply: reply.status, edit: edit.status };
  }, receiptId);
  expect(stranger.reply).toBe(403); // the fan is signed in, but was not the one paid
  expect(stranger.edit).toBe(404); // the fan has no page; the creator's is untouched
  await fanContext.close();

  // ── keys: add a spare passkey and a backup wallet, then remove the backup ──
  await page.goto("/app/keys");
  await expect(page.getByText("You have only one key")).toBeVisible();
  await shot("21-keys-one");
  // a spare on the same device would be no backup at all, so the device refuses it and says why
  await page.getByRole("button", { name: "Add a spare passkey" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("This device already holds a passkey for this account", { timeout: 30_000 });
  // on a second device (another phone, a laptop, a security key) it is added
  const key = await context.newCDPSession(page);
  await key.send("WebAuthn.enable");
  const { authenticatorId: keyId } = await key.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  // A real browser lets the person choose which device answers each prompt. The test browser cannot, so once the
  // spare is on the security key the key is unplugged, before the next prompt (approving the change with the
  // account's own passkey, which comes right after the gas sponsor answers) goes out.
  let unplugged = false;
  await page.route("**/api/relay/sponsor", async (route) => {
    if (!unplugged) {
      unplugged = true;
      await expect.poll(async () => (await key.send("WebAuthn.getCredentials", { authenticatorId: keyId })).credentials.length, { timeout: 30_000 }).toBe(1);
      await key.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: keyId });
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Add a spare passkey" }).click();
  await expect(page.getByText("Spare passkey added.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("key")).toHaveCount(2);
  await page.getByRole("button", { name: "Add a backup wallet address" }).click();
  await page.getByLabel("Backup wallet address").fill("not an address");
  await page.getByRole("button", { name: "Add backup", exact: true }).click();
  await expect(page.locator("p[role=alert]")).toContainText("does not look like a wallet address");
  await page.getByLabel("Backup wallet address").fill("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
  await page.getByRole("button", { name: "Add backup", exact: true }).click();
  await expect(page.getByText("Backup wallet added.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("key")).toHaveCount(3);
  await shot("22-keys-three");
  await page.getByRole("button", { name: "Remove Backup wallet" }).click();
  await expect(page.getByText("Key removed.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("key")).toHaveCount(2);
  expect(await pub.getCode({ address: creatorWallet })).toBeTruthy();

  // ── pay someone by name from the keypad ──
  await page.goto("/send");
  await page.getByLabel("Pay to").fill("anish.qie");
  await expect(page.getByTestId("target")).toContainText("a real name on the QIE chain");
  for (const k of ["1", ".", "5", "0"]) await page.getByRole("button", { name: k === "." ? "Decimal point" : k, exact: true }).click();
  await expect(page.getByTestId("amount")).toHaveText("$1.50");
  await shot("23-send");
  await page.getByRole("button", { name: /Smile to pay \$1.50/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("payee")).toHaveText("anish.qie");
  await expect(page.getByTestId("payer")).toHaveText(handle);

  // ── a link with the amount already set opens the pay screen on that amount ──
  await page.goto(`/${handle}/pay?amount=1200`);
  await expect(page.getByRole("textbox", { name: "Amount in dollars" })).toHaveValue("12");

  // ── sign out, then back in with nothing but the passkey ──
  await page.goto("/app/keys");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await shot("25-signed-out");
  await page.getByRole("button", { name: "Sign in with your passkey" }).click();
  await expect(page.getByRole("heading", { name: handle })).toBeVisible({ timeout: 30_000 });
});

test("names that would mislead are refused", async ({ page, context, problems }) => {
  void problems;
  await addPasskeyDevice(context, page);
  await page.goto("/start");
  const box = page.getByLabel("Pick your name");
  const status = page.locator("#handle-status");
  await box.fill("anish"); // a real .qie name owned by someone else
  await expect(status).toContainText("anish.qie is a real name owned by someone else");
  await expect(page.getByRole("button", { name: "Claim it with Face ID" })).toBeDisabled();
  await box.fill("admin");
  await expect(status).toContainText("kept for the app itself");
  await box.fill("ab");
  await expect(status).toContainText("at least 3");
  await box.fill("Mo Mo!");
  await expect(box).toHaveValue("momo"); // capitals, spaces and symbols never get in
});

test("a name that does not exist is a clear dead end, not a pay page", async ({ page }) => {
  const res = await page.goto("/this-name-does-not-exist-9f3a.qie");
  expect(res!.status()).toBe(404);
  const res2 = await page.goto("/nobodyhasthishandle");
  expect(res2!.status()).toBe(404);
});

test("an edit made just before leaving the builder is not lost", async ({ page, context, problems }) => {
  void problems;
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("quick");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  // type, then leave at once, without waiting for "Saved"
  await page.getByLabel("A line about you").fill("typed and left straight away");
  await page.getByRole("link", { name: "Look", exact: true }).click();
  await page.getByRole("radio", { name: /Wisteria/ }).click();
  await page.getByRole("button", { name: "Wear this look" }).click();
  await expect(page.getByText("Your page is wearing it now.")).toBeVisible();
  // both changes are on the public page: the look did not overwrite the line, and the line was not dropped
  await page.goto(`/${handle}`);
  await expect(page.getByText("typed and left straight away")).toBeVisible();
  await expect(page.locator("[data-theme='fuji']").first()).toBeVisible();
});
