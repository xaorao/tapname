import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** When QIE's nodes stop answering the browser, the money screen says so plainly instead of waiting forever. */
test("the QIE network not answering: the money screen says so, and recovers by itself", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/Failed to load resource|ERR_FAILED|net::/);
  await addPasskeyDevice(context, page);
  await page.goto(`/start?name=${uniqueHandle("rpc")}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.route(/127\.0\.0\.1:8545|rpc\d?mainnet\.qie\.digital/, (r) => r.abort("failed"));
  await page.goto("/app/money");
  await expect(page.getByTestId("balance-unreachable")).toBeVisible({ timeout: 30_000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await expect(page.getByTestId("balance-unreachable")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("balance")).not.toHaveText("…");
});
