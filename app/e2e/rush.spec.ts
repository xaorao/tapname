import { type Address, parseAbi } from "viem";
import { addPasskeyDevice, deployment, expect, pub, sendQie, test } from "./helpers";

const RECEIPTS = parseAbi(["function receivedCount(address source, address payee) view returns (uint256)"]);
const PEOPLE = 20;

/**
 * Twenty newcomers pay the same page in the same moment, each from their own browser with their own passkey. Every
 * one is paid exactly once, each gets their own receipt, the relayer keeps going, and the checkout holds nothing.
 */
test("a rush: twenty people pay at once and every payment lands exactly once", async ({ browser, problems }, info) => {
  void problems;
  test.setTimeout(600_000);
  const payee = (await (await fetch(`${info.project.use.baseURL ?? "http://localhost:3210"}/api/v1/names/anish.qie`)).json()).payee as Address;
  const count = () => pub.readContract({ address: deployment.receipts as Address, abi: RECEIPTS, functionName: "receivedCount", args: [deployment.checkout as Address, payee] });
  const before = await count();

  // everyone gets to the pay screen with money in their account
  const people = await Promise.all(
    Array.from({ length: PEOPLE }, async () => {
      const ctx = await browser.newContext({ ...info.project.use });
      const p = await ctx.newPage();
      await addPasskeyDevice(ctx, p);
      await p.goto("/anish.qie/pay");
      await p.getByRole("button", { name: "$1", exact: true }).click();
      await p.getByRole("button", { name: /Smile to pay/ }).click();
      await expect(p).toHaveURL(/\/add-money/, { timeout: 120_000 });
      const wallet = (await p.getByTestId("address").textContent())!.trim() as Address;
      return { ctx, p, wallet };
    }),
  );
  for (const x of people) await sendQie(x.wallet, "20");
  await Promise.all(people.map(async (x) => {
    await expect(x.p.getByTestId("pocket")).toContainText("The money arrived", { timeout: 60_000 });
    await x.p.getByRole("link", { name: "Back to pay" }).click();
    await expect(x.p.getByRole("button", { name: /Smile to pay/ })).toBeEnabled();
  }));

  // then all of them press pay together
  await Promise.all(people.map((x) => x.p.getByRole("button", { name: /Smile to pay/ }).click()));
  await Promise.all(people.map((x) => expect(x.p.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 300_000 })));

  // twenty receipts, one each, all different, and the checkout holds nothing
  const numbers = await Promise.all(people.map(async (x) => Number(((await x.p.getByRole("heading", { name: /Receipt No\./ }).textContent()) ?? "").match(/\d+/)![0])));
  expect(new Set(numbers).size).toBe(PEOPLE);
  const after = await count();
  expect(Number(after) - Number(before)).toBe(PEOPLE);
  expect(await pub.getBalance({ address: deployment.checkout as Address })).toBe(0n);
  // each person paid once: their balance went down by one payment, not two
  for (const x of people) expect(await pub.getBalance({ address: x.wallet })).toBeGreaterThan(10n ** 18n * 10n);
  await Promise.all(people.map((x) => x.ctx.close()));
});
