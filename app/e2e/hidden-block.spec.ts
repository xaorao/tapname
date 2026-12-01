import AxeBuilder from "@axe-core/playwright";
import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** A block the owner hides stays readable in the builder: marked as hidden, never faded below readable contrast. */
test("a hidden block in the builder is marked and still readable", async ({ page, context }) => {
  await addPasskeyDevice(context, page);
  await page.goto(`/start?name=${uniqueHandle("hide")}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.getByRole("switch", { name: /^Show / }).first().click();
  await expect(page.locator('[data-testid="block"][data-hidden="true"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="block"][data-hidden="true"]')).toContainText("Hidden ·");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const axe = await new AxeBuilder({ page }).include('[data-testid="block"][data-hidden="true"]').withTags(["wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.id === "color-contrast"), scheme).toEqual([]);
  }
});
