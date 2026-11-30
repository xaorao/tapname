import { type Address } from "viem";
import { addPasskeyDevice, expect, pub, sendQie, test } from "./helpers";

/** The promise on the home page: if a name changes hands while you pay, the payment stops and you keep your money. */
test("a .qie name that changes owner while the pay screen is open stops the payment, says why, and moves nothing", async ({ page, context, problems }) => {
  void problems;
  test.setTimeout(180_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(wallet, "20");
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();
  await expect(page.getByRole("button", { name: /Smile to pay/ })).toBeEnabled();
  // while the screen is open, the name is given to someone else
  await page.route("**/api/resolve?**", async (route) => {
    const r = await route.fetch();
    const body = await r.json();
    await route.fulfill({ response: r, json: { ...body, payee: "0x000000000000000000000000000000000000dEaD" } });
  });
  const had = await pub.getBalance({ address: wallet });
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.locator("p[role=alert]")).toContainText("anish.qie has a new owner since you opened this page, so nothing was paid.");
  expect(await pub.getBalance({ address: wallet })).toBe(had);
  await page.unrouteAll({ behavior: "wait" });
});
