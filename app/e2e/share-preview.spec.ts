import { addPasskeyDevice, expect, test, uniqueHandle } from "./helpers";

/** A link pasted into X, Telegram or WhatsApp shows a picture only if its preview address is on this site. */
test("a page's share preview points at this site and loads", async ({ page, context }) => {
  const handle = uniqueHandle("share");
  await addPasskeyDevice(context, page);
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });

  const site = new URL(page.url()).origin;
  const images: string[] = [];
  for (const path of [`/${handle}`, "/"]) {
    const html = await (await page.request.get(path)).text();
    const found = [...html.matchAll(/<meta (?:property|name)="(?:og|twitter):image" content="([^"]+)"/g)].map((m) => m[1]);
    expect(found.length, `${path} has a share picture`).toBeGreaterThan(0);
    images.push(...found);
  }
  expect(images.length).toBeGreaterThan(0);
  for (const src of images) {
    const url = new URL(src);
    expect(url.origin).toBe(site);
    const img = await page.request.get(url.pathname + url.search);
    expect(img.status()).toBe(200);
    expect(img.headers()["content-type"]).toContain("image/png");
  }
});
