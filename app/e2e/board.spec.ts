import type { Page } from "@playwright/test";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * A board for supporters: closed to everyone else (not one message leaks), opened by supporting, with replies,
 * pinning by the owner only, and removal by the writer or the owner only.
 */
test("a supporters' board: closed to outsiders, then messages, replies, pinning and removing", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[034]/);
  test.setTimeout(300_000);
  const claim = async (p: Page, name: string) => {
    await p.goto(`/start?name=${name}`);
    await p.getByRole("button", { name: "Claim it with Face ID" }).click();
    await p.getByRole("button", { name: "Lock it with Face ID" }).click();
    await expect(p).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
    return p.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.wallet as string);
  };
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("host");
  const owner = await claim(page, handle);
  await page.getByRole("button", { name: "Add a block" }).click();
  await page.getByRole("button", { name: /^Board/ }).click();
  await page.getByLabel("Title").fill("Cat people");
  await page.getByLabel("Who can read and write here").selectOption({ label: "Supporters: Friend and above ($1 given)" });
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  const blockId = await page.evaluate(async () => (await (await fetch("/api/account/me")).json()).account.page.blocks.find((b: { type: string }) => b.type === "board").id as string);
  const board = `/${handle}/board/${blockId}`;
  const call = (p: Page, body: object) =>
    p.evaluate(async ([o, b, extra]) => (await fetch("/api/board", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: o, blockId: b, ...(extra as object) }) })).status, [owner, blockId, body] as const);

  // the owner writes first
  await page.goto(board);
  await page.getByLabel("Write to the board").fill("OWNER-HELLO welcome, cat people");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByTestId("thread")).toHaveCount(1);

  // an outsider with an account: closed, nothing leaks, cannot write
  const fc = await browser.newContext({ ...info.project.use });
  const fan = await fc.newPage();
  await addPasskeyDevice(fc, fan);
  const fanHandle = uniqueHandle("fan");
  const fanWallet = await claim(fan, fanHandle);
  await fan.goto(`/${handle}`);
  await fan.getByRole("link", { name: /Cat people/ }).click();
  await expect(fan.getByTestId("board-locked")).toContainText("level 1, Friend");
  await fan.screenshot({ path: `e2e/shots/${info.project.name}/220-board-locked.png`, fullPage: true });
  expect(await fan.evaluate(async (u) => (await fetch(u)).text(), `/api/board?owner=${owner}&block=${blockId}`)).not.toContain("OWNER-HELLO");
  expect(await call(fan, { action: "write", body: "let me in" })).toBe(403);
  // someone signed out sees the same closed door
  const anon = await browser.newContext({ ...info.project.use });
  expect(await (await anon.request.get(`/api/board?owner=${owner}&block=${blockId}`)).text()).not.toContain("OWNER-HELLO");
  await anon.close();

  // supporting opens it
  await sendQie(fanWallet as `0x${string}`, "200");
  await fan.getByRole("link", { name: "Send $1 and come in" }).click();
  await fan.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(fan.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await fan.goto(board);
  await expect(fan.getByTestId("thread")).toContainText("OWNER-HELLO welcome");
  await fan.getByLabel("Write to the board").fill("FAN-MSG hello from a new friend");
  await fan.getByRole("button", { name: "Post", exact: true }).click();
  await expect(fan.getByTestId("thread")).toHaveCount(2);
  await expect(fan.getByTestId("thread").first()).toContainText("FAN-MSG");
  await fan.getByTestId("thread").nth(1).getByRole("button", { name: "Reply" }).click();
  await fan.getByLabel("Write a reply").fill("FAN-REPLY thank you for having me");
  await fan.getByRole("button", { name: "Send reply" }).click();
  await expect(fan.getByTestId("reply")).toContainText("FAN-REPLY");

  // what a member may not do
  const ids = (await fan.evaluate(async (u) => (await (await fetch(u)).json()).threads.map((t: { id: number; body: string }) => [t.body.slice(0, 5), t.id]), `/api/board?owner=${owner}&block=${blockId}`)) as [string, number][];
  const ownerMsg = ids.find(([b]) => b === "OWNER")![1];
  const fanMsg = ids.find(([b]) => b === "FAN-M")![1];
  expect(await call(fan, { action: "pin", id: fanMsg, pinned: true })).toBe(403);
  expect(await call(fan, { action: "remove", id: ownerMsg })).toBe(403);
  expect(await call(fan, { action: "write", body: "   " })).toBe(400);
  expect(await call(fan, { action: "write", body: "x".repeat(1001) })).toBe(400);
  expect(await call(fan, { action: "write", body: "reply to nothing", parentId: 999_999 })).toBe(404);
  await expect(fan.getByRole("button", { name: "Pin" })).toHaveCount(0);

  // the owner pins the newer of the two; here the older one, so that order visibly changes
  await page.reload();
  await expect(page.getByTestId("thread")).toHaveCount(2);
  await expect(page.getByTestId("thread").nth(1)).toContainText("OWNER-HELLO");
  await page.getByTestId("thread").nth(1).getByRole("button", { name: "Pin" }).click();
  await expect(page.getByTestId("thread").first()).toContainText("pinned");
  await expect(page.getByTestId("thread").first()).toContainText("OWNER-HELLO");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/221-board.png`, fullPage: true });

  // the fan removes their own reply; the owner removes the fan's message
  await fan.reload();
  await fan.getByRole("button", { name: "Remove the reply by you" }).click();
  await expect(fan.getByTestId("reply")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: `Remove the message by ${fanHandle}` }).click();
  await expect(page.getByTestId("thread")).toHaveCount(1);
  await fan.reload();
  await expect(fan.getByText("FAN-MSG")).toHaveCount(0);
  await fc.close();
});
