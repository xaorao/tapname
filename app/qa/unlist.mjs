// End of the QA run: our own test pages leave Discover, using the owner's own switch on the Buttons and alerts screen.
// The QIE Wallet user's page is reached through the real extension's sign-in; the passkey pages through their passkeys.
import { BASE, passkey, person, step } from "./lib.mjs";

for (const name of process.argv.slice(2)) {
  const who = await person(name, { size: "desktop", theme: "light", video: false, extension: name === "p8wallet" ? "/Users/prateektripathi/hak/.qa/qiewallet-ext" : null });
  await passkey(who);
  await step(who, "P12", `${name}'s test page is taken out of Discover by its owner`, async () => {
    await who.page.goto(`${BASE}/app/widgets`);
    const box = who.page.locator("section[aria-label=Discover] input[type=checkbox]");
    await box.waitFor({ timeout: 60_000 });
    if (await box.isChecked()) await box.uncheck();
    await who.page.waitForTimeout(2500);
    await who.page.reload();
    await box.waitFor({ timeout: 60_000 });
    return (await box.isChecked()) ? { ok: false, note: "still listed" } : { note: "not listed" };
  });
  await who.ctx.close();
}
