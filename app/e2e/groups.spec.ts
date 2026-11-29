import type { Page } from "@playwright/test";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Three people share costs. Balances are told in plain words, debts are simplified, and paying back is a real
 * payment: a debt only goes down when the chain shows the right person paid the right person.
 */
test("a group: split costs, see who owes whom, and pay back for real", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[0349]/);
  test.setTimeout(300_000);
  const person = async () => {
    const c = await browser.newContext({ ...info.project.use });
    const p = await c.newPage();
    await addPasskeyDevice(c, p);
    return { c, p };
  };
  const walletOf = (p: Page) => p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string) as Promise<`0x${string}`>;
  const postGroups = (p: Page, body: object) =>
    p.evaluate(async (b) => (await fetch("/api/groups", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, body);

  // Ann has a page; she starts the group
  await addPasskeyDevice(context, page);
  await page.goto(`/start?name=${uniqueHandle("ann")}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.goto("/app/groups");
  await page.getByLabel("Start a group").fill("Kyoto trip");
  await page.getByRole("button", { name: "Start the group" }).click();
  await expect(page).toHaveURL(/\/app\/groups\/[a-z0-9]{10}$/);
  const id = page.url().split("/").pop()!;
  const invite = await page.evaluate(async (g) => (await (await fetch(`/api/groups?id=${g}`)).json()).group.invite as string, id);

  // Bob and Cat join from the invite link, with no account beforehand
  const bob = await person();
  const cat = await person();
  for (const [x, nick] of [[bob, "Bob"], [cat, "Cat"]] as const) {
    await x.p.goto(invite);
    await expect(x.p.getByRole("heading", { name: "Join “Kyoto trip”" })).toBeVisible();
    await x.p.getByLabel("Your name in this group").fill(nick);
    await x.p.getByRole("button", { name: "Join with Face ID" }).click();
    await expect(x.p).toHaveURL(new RegExp(`/app/groups/${id}$`), { timeout: 30_000 });
  }
  const [annW, bobW, catW] = [await walletOf(page), await walletOf(bob.p), await walletOf(cat.p)];

  // Ann paid $30 for dinner, shared by all three
  await page.reload();
  await expect(page.getByTestId("member")).toHaveCount(3);
  await page.getByLabel("What for").fill("Dinner");
  await page.getByLabel("Dollars").fill("30");
  await page.getByRole("button", { name: "Add this cost" }).click();
  await expect(page.getByTestId("summary")).toContainText("You are owed $20.00");
  await expect(page.getByTestId("transfer")).toHaveCount(2);
  await expect(page.getByTestId("transfer").first()).toContainText(/^(Bob|Cat) owes you \$10\.00/);

  // Bob paid $9 for a taxi that only Ann and Cat took: $5 for Ann, $4 for Cat
  await bob.p.reload();
  await expect(bob.p.getByTestId("summary")).toContainText("You owe $10.00");
  await bob.p.getByLabel("What for").fill("Taxi");
  await bob.p.getByLabel("Dollars").fill("9");
  await bob.p.getByRole("group", { name: "Shared by" }).getByLabel("Me").uncheck();
  await bob.p.getByLabel("Not equal: type each share").check();
  const shareInputs = bob.p.getByRole("textbox", { name: /^Share of/ });
  await expect(shareInputs).toHaveCount(2);
  await shareInputs.nth(0).fill("5");
  await expect(bob.p.getByText("Shares add up to $5.00 of $9.00.")).toBeVisible();
  await expect(bob.p.getByRole("button", { name: "Add this cost" })).toBeDisabled();
  await shareInputs.nth(1).fill("4");
  await bob.p.getByRole("button", { name: "Add this cost" }).click();
  // Ann +30 -10 -5 = +15, Bob -10 +9 = -1, Cat -10 -4 = -14
  await expect(bob.p.getByTestId("summary")).toContainText("You owe $1.00");
  await bob.p.screenshot({ path: `e2e/shots/${info.project.name}/180-group.png`, fullPage: true });
  await cat.p.reload();
  await expect(cat.p.getByTestId("summary")).toContainText("You owe $14.00");
  await page.reload();
  await expect(page.getByTestId("summary")).toContainText("You are owed $15.00");

  // ── hostile cases ──
  const dan = await person();
  await dan.p.goto("/g/aaaaaaaaaa?k=wrong");
  await expect(dan.p.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();
  await dan.p.goto(`/g/${id}?k=${"a".repeat(16)}`);
  await expect(dan.p.getByRole("heading", { name: "This invite link does not work" })).toBeVisible();
  // Dan makes an account elsewhere, then tries the group without the secret
  await dan.p.goto(`/start?name=${uniqueHandle("dan")}`);
  await dan.p.getByRole("button", { name: "Claim it with Face ID" }).click();
  await dan.p.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(dan.p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  expect(await dan.p.evaluate(async (g) => (await fetch(`/api/groups?id=${g}`)).status, id)).toBe(404);
  expect(await dan.p.evaluate(async (g) => (await fetch(`/api/groups?what=csv&id=${g}`)).status, id)).toBe(404);
  expect(await postGroups(dan.p, { action: "join", id, secret: "a".repeat(16) })).toBe(404);
  expect(await postGroups(bob.p, { action: "join", id, secret: invite.split("k=")[1], nick: "<img src=x>" })).toBe(400);
  expect(await postGroups(dan.p, { action: "expense", id, title: "Fake", cents: 100_000, payer: annW, among: [bobW] })).toBe(404);
  // a member cannot remove someone else's cost, invent an uneven split that does not add up, bill an outsider, or settle a debt they do not have
  const dinnerId = await page.evaluate(async (g) => (await (await fetch(`/api/groups?id=${g}`)).json()).group.expenses.find((e: { title: string }) => e.title === "Dinner").id as number, id);
  expect(await postGroups(bob.p, { action: "remove", id, expenseId: dinnerId })).toBe(403);
  expect(await postGroups(bob.p, { action: "expense", id, title: "Bad", cents: 1000, payer: bobW, among: [annW, catW], amounts: { [annW]: 900, [catW]: 900 } })).toBe(400);
  expect(await postGroups(bob.p, { action: "expense", id, title: "Bad", cents: 1000, payer: bobW, among: [await walletOf(dan.p)] })).toBe(400);
  expect(await postGroups(page, { action: "settle", id, to: bobW })).toBe(409);

  // ── paying back ──
  // Someone else paying Cat's request gives Ann the money but does not clear Cat's debt: only Cat's payment does.
  await cat.p.getByRole("button", { name: "Pay $14.00" }).click();
  await expect(cat.p).toHaveURL(/\/q\/[a-z0-9]{10}$/);
  const catRequest = new URL(cat.p.url()).pathname;
  await sendQie(await walletOf(dan.p), "300");
  await dan.p.goto(catRequest);
  await dan.p.getByRole("button", { name: "Smile to pay $14.00" }).click();
  await expect(dan.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await cat.p.goto(`/app/groups/${id}`);
  await expect(cat.p.getByTestId("summary")).toContainText("You owe $14.00");
  await expect(cat.p.getByTestId("paid-back")).toHaveCount(0);

  // Bob pays his $1 himself
  await sendQie(bobW, "100");
  await bob.p.getByRole("button", { name: "Pay $1.00" }).click();
  await expect(bob.p.getByRole("heading", { name: /asks for \$1/ })).toBeVisible();
  await expect(bob.p.getByText("“Settle up: Kyoto trip”")).toBeVisible();
  await bob.p.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(bob.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await bob.p.goto(`/app/groups/${id}`);
  await expect(bob.p.getByTestId("summary")).toContainText("You are all square");
  await expect(bob.p.getByTestId("paid-back")).toHaveCount(1);
  await expect(bob.p.getByTestId("paid-back")).toContainText("You paid");
  await bob.p.screenshot({ path: `e2e/shots/${info.project.name}/181-group-settled.png`, fullPage: true });
  await page.reload();
  await expect(page.getByTestId("summary")).toContainText("You are owed $14.00");
  await expect(page.getByTestId("transfer")).toHaveCount(1);
  // the receipt behind the pay-back opens
  await page.getByTestId("paid-back").click();
  await expect(page.getByRole("heading", { name: /Receipt No\./ })).toBeVisible();

  // the history as a file
  await page.goto(`/app/groups/${id}`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Save the history as a file" }).click()]);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const csv = Buffer.concat(chunks).toString();
  expect(csv).toContain("kind,when_utc,what,from,to,usd");
  expect(csv).toMatch(/cost,.*,Dinner,.*,30\.00/);
  expect(csv).toMatch(/paid back,.*,1\.00/);

  // splitting by shares: Ann pays $9 for snacks, Bob has two shares and Cat one
  await page.getByLabel("What for").fill("Snacks");
  await page.getByLabel("Dollars").fill("9");
  await page.getByRole("group", { name: "Shared by" }).getByLabel("Me").uncheck();
  await page.getByLabel("Not equal: split by shares, like 2 to 1").check();
  await page.getByLabel("Shares for Bob").fill("2");
  await expect(page.getByText("$6.00")).toBeVisible();
  await expect(page.getByText("$3.00")).toBeVisible();
  await page.getByRole("button", { name: "Add this cost" }).click();
  await expect(page.getByTestId("summary")).toContainText("You are owed $23.00"); // 14 + 9
  await bob.p.goto(`/app/groups/${id}`);
  await expect(bob.p.getByTestId("summary")).toContainText("You owe $6.00");

  // nobody leaves with a debt; someone who is even can go
  await expect(bob.p.getByRole("button", { name: "Settle up before leaving" })).toBeDisabled();
  expect(await postGroups(bob.p, { action: "leave", id })).toBe(409);
  await bob.p.getByRole("button", { name: "Pay $6.00" }).click();
  await bob.p.getByRole("button", { name: "Smile to pay $6.00" }).click();
  await expect(bob.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await bob.p.goto(`/app/groups/${id}`);
  await expect(bob.p.getByTestId("summary")).toContainText("You are all square", { timeout: 40_000 }); // the page catches up by itself
  await bob.p.getByRole("button", { name: "Leave the group" }).click();
  await expect(bob.p).toHaveURL(/\/app\/groups$/);
  await expect(bob.p.getByTestId("group")).toHaveCount(0);
  expect(await bob.p.evaluate(async (g) => (await fetch(`/api/groups?id=${g}`)).status, id)).toBe(404);
  await page.reload();
  await expect(page.getByTestId("member")).toHaveCount(2);

  // each person's own history as a file
  const mine = await bob.p.evaluate(async () => (await fetch("/api/history")).text());
  expect(mine.split("\n")[0]).toBe("receipt,when_utc,direction,other_party,amount,currency,about_usd,transaction,explorer");
  expect(mine).toMatch(/,paid,.*,QIE,6\.00,/);
  expect(mine).toMatch(/,paid,.*,QIE,1\.00,/);
  const signedOut = await browser.newContext({ ...info.project.use });
  expect((await signedOut.request.get("/api/history")).status()).toBe(401);
  await signedOut.close();
  for (const x of [bob, cat, dan]) await x.c.close();
});
