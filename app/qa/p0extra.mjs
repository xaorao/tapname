// P0 leftovers: Discover's search and tabs clicked as a visitor, and an invoice opened and printed by a stranger.
import { BASE, EV, person, step } from "./lib.mjs";

const v = await person("visitor", { size: "phone", theme: "light" });
const p = v.page;
await step(v, "P0", "Discover: search for momo finds the demo page", async () => {
  await p.goto(`${BASE}/discover`);
  await p.getByLabel("Search pages").fill("momo");
  await p.getByLabel("Search pages").press("Enter");
  await p.waitForURL(/q=momo/);
  const hits = await p.getByTestId("listing").allInnerTexts();
  await p.getByLabel("Search pages").fill("nobodyhasthisxyz");
  await p.getByLabel("Search pages").press("Enter");
  await p.waitForURL(/q=nobodyhasthisxyz/);
  const none = await p.getByTestId("listing").count();
  const said = (await p.locator("main").innerText()).replace(/\n+/g, " · ");
  return hits.length >= 1 && hits.every((h) => /momo/i.test(h)) && none === 0 ? { note: `"momo": ${hits.length} result(s); nonsense: none, page says "${said.slice(80, 200)}"` } : { ok: false, note: `${hits.join(" | ")} / ${none}` };
});
for (const tab of ["Trending", "New", "Top", "Events near you"]) {
  await step(v, "P0", `Discover: the ${tab} tab`, async () => {
    await p.goto(`${BASE}/discover`);
    await p.getByRole("link", { name: tab, exact: true }).first().click();
    await p.waitForTimeout(2500);
    const t = (await p.locator("main").innerText()).replace(/\n+/g, " · ");
    return /went wrong/i.test(t) ? { ok: false, note: t.slice(0, 200) } : { note: t.slice(0, 200) };
  });
}
await step(v, "P0", "a stranger opens the invoice for receipt 2 and prints it", async () => {
  await p.goto(`${BASE}/r/2`);
  await p.getByRole("link", { name: /Invoice/ }).click();
  await p.waitForLoadState("networkidle");
  await p.emulateMedia({ media: "print" });
  await p.screenshot({ path: `${EV}/screenshots/P0/invoice-print.png`, fullPage: true });
  const pdf = await p.pdf({ path: `${EV}/screenshots/P0/invoice.pdf` }).catch((e) => String(e));
  const t = (await p.locator("body").innerText()).replace(/\n+/g, " · ");
  await p.emulateMedia({ media: "screen" });
  return /Invoice|Receipt/.test(t) ? { note: `${t.slice(0, 200)} | pdf ${typeof pdf === "string" ? "not available headed" : "saved"}` } : { ok: false, note: t.slice(0, 200) };
});
await v.ctx.close();
