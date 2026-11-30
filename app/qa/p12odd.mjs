// P12, unscripted: what a curious or careless person types or clicks. Each address is opened signed out, its words
// read, its console watched, and its screen kept.
import { BASE, person, step } from "./lib.mjs";

const odd = [
  ["/r/999999", "a receipt that does not exist"],
  ["/r/abc", "a receipt number that is not a number"],
  ["/q/zzzzzzzzzz", "a request that does not exist"],
  ["/c", "a money link with no key"],
  ["/c#", "a money link with an empty key"],
  ["/nobody-has-this-name-xyz", "a name nobody has"],
  ["/ANISH.QIE", "a .qie name in capitals"],
  ["/anish.qie/pay?amount=999999999", "an amount far over the limit in the address"],
  ["/anish.qie/pay?amount=-50", "a negative amount in the address"],
  ["/anish.qie/pay?amount=abc", "an amount that is not a number"],
  ["/momo/p/nope", "a product that does not exist"],
  ["/momo/book/nope", "a booking that does not exist"],
  ["/momo/checkout?amount=50&order=bad order!&back=javascript:alert(1)", "a checkout link with a bad order id and a script as its return address"],
  ["/momo/checkout?amount=50&order=A1&back=http://evil.example/steal", "a checkout link returning to a plain-http address"],
  ["/add-money", "add money with no account"],
  ["/send", "send with no account"],
  ["/app", "the app with no account"],
  ["/app/activity", "activity with no account"],
  ["/g/abc", "a group link that is cut short"],
  ["/proof?x=<script>alert(1)</script>", "the proof page with markup in its address"],
];

const s = await person("p12curious", { size: "phone", theme: "light", video: false });
s.allow.push(/status of 404/, /status of 400/);
for (const [path, what] of odd) {
  await step(s, "P12", `a curious visitor opens ${what}`, async () => {
    let dialog = false;
    s.page.once("dialog", async (d) => { dialog = true; await d.dismiss(); });
    const res = await s.page.goto(`${BASE}${path}`);
    await s.page.waitForLoadState("networkidle");
    await s.page.waitForTimeout(800);
    const t = (await s.page.locator("body").innerText()).replace(/\n+/g, " · ");
    const crash = /Application error|Internal Server Error|Unhandled|TypeError|undefined|NaN|\[object Object\]/.test(t);
    return !crash && !dialog && (res?.status() ?? 0) < 500 ? { note: `${res?.status()} → ${s.page.url().replace(BASE, "")} | ${t.slice(0, 170)}` } : { ok: false, note: `${res?.status()} dialog ${dialog} | ${t.slice(0, 220)}` };
  });
}
await s.ctx.close();
