// P8: walk the real QIE Wallet extension's own screens with the QA test wallet, one action per argument, printing
// and screenshotting each screen so every step is read before the next. Actions: "click:<text>", "fill:<n>:<value>",
// "phrase" (types the QA wallet's words into the import boxes), "password" (a disposable password for this test
// wallet only), "wait".  The phrase and password are never printed.
import { readFileSync } from "node:fs";
import { EV, person } from "./lib.mjs";
const EXT = "/Users/prateektripathi/hak/.qa/qiewallet-ext";
const env = Object.fromEntries(readFileSync("/Users/prateektripathi/hak/.secrets/qa-wallet.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const PASSWORD = env.QA_WALLET_EXTENSION_PASSWORD;
const w = await person("p8wallet", { size: "desktop", theme: "light", video: false, extension: EXT });
let [sw] = w.ctx.serviceWorkers();
if (!sw) sw = await w.ctx.waitForEvent("serviceworker", { timeout: 20_000 });
const id = new URL(sw.url()).host;
const tab = w.page;
await tab.goto(`chrome-extension://${id}/popup.html`);
await tab.waitForTimeout(2500);
let n = 0;
const show = async () => {
  n++;
  // the import screen shows the recovery words: its boxes are covered in the saved picture
  await tab.screenshot({ path: `${EV}/screenshots/P8/onboard-${String(n).padStart(2, "0")}.png`, mask: [tab.locator("input:not([type=checkbox]), textarea")], maskColor: "#000" });
  const text = (await tab.locator("body").innerText()).replace(/\n+/g, " | ");
  const masked = env.QA_WALLET_MNEMONIC ? text.split(" ").map((t) => (env.QA_WALLET_MNEMONIC.split(" ").includes(t.replace(/[|]/g, "")) ? "•••" : t)).join(" ") : text;
  console.log(`--- ${n} ${tab.url().split("#")[1] ?? ""}\n${masked.slice(0, 700)}`);
  console.log("buttons:", (await tab.getByRole("button").allInnerTexts()).map((b) => b.trim()).filter(Boolean).join(" / ").slice(0, 300));
  console.log("inputs:", await tab.locator("input, textarea").count());
};
await show();
for (const a of process.argv.slice(2)) {
  const [kind, ...rest] = a.split(":");
  if (kind === "click") await tab.getByText(rest.join(":"), { exact: false }).first().click();
  if (kind === "button") await tab.getByRole("button", { name: rest.join(":"), exact: true }).first().click();
  if (kind === "goto") await tab.goto(`chrome-extension://${id}/popup.html#${rest.join(":")}`);
  if (kind === "fill") await tab.locator("input, textarea").nth(Number(rest[0])).fill(rest.slice(1).join(":"));
  if (kind === "phrase") {
    const words = env.QA_WALLET_MNEMONIC.split(/\s+/);
    const boxes = tab.locator("input:not([type=checkbox]), textarea");
    if ((await boxes.count()) >= words.length) for (let i = 0; i < words.length; i++) await boxes.nth(i).fill(words[i]);
    else await boxes.first().fill(words.join(" "));
  }
  if (kind === "password") {
    if (!PASSWORD) throw new Error("set QA_WALLET_EXTENSION_PASSWORD in .secrets/qa-wallet.env first");
    const pw = tab.locator("input[type=password]");
    for (let i = 0; i < (await pw.count()); i++) await pw.nth(i).fill(PASSWORD);
  }
  if (kind === "check") await tab.locator("input[type=checkbox]").nth(Number(rest[0] ?? 0)).check({ force: true });
  await tab.waitForTimeout(2500);
  await show();
}
await w.ctx.close();
