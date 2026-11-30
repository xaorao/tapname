import { BASE, EV, person, step } from "./lib.mjs";
for (const [size, theme] of [["phone", "light"], ["desktop", "dark"]]) {
  const v = await person("visitor", { size, theme, video: false });
  await step(v, "P0", "tapping the picture of the demo page on the home page opens the real demo page", async () => {
    await v.page.goto(`${BASE}/`);
    await v.page.getByRole("link", { name: "Open our demo page" }).click();
    await v.page.waitForURL(/\/momo$/, { timeout: 30_000 });
    await v.page.screenshot({ path: `${EV}/screenshots/P0/demo-picture-${size}-${theme}.png` });
    return { note: v.page.url() };
  });
  await v.ctx.close();
}
