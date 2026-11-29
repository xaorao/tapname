import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { type Address, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { addPasskeyDevice, deployment, expect, pub, sendQie, test, uniqueHandle } from "./helpers";

/**
 * The hostile pass. Everything a careless or hostile person can do to the product: call every door with no session,
 * with junk, or as someone else; type nonsense into every box; cancel Face ID; tap pay twice; lose the relayer or the
 * chain halfway. Each must end in a clear message, a sane screen and no money moved that the person did not mean.
 */

const BASE = process.env.E2E_BASE_URL || "http://localhost:3210";
const receiptsAbi = parseAbi(["function count() view returns (uint256)"]);
const receiptCount = () => pub.readContract({ address: deployment.receipts as Address, abi: receiptsAbi, functionName: "count" });

/** Signs a fresh throwaway wallet in through the same sentence a QIE Wallet would sign. */
async function walletSession(): Promise<{ api: APIRequestContext; wallet: Address }> {
  const account = privateKeyToAccount(generatePrivateKey());
  const api = await pwRequest.newContext({ baseURL: BASE });
  const { message } = await (await api.get(`/api/account/wallet/challenge?address=${account.address}`)).json();
  const signature = await account.signMessage({ message });
  const res = await api.post("/api/account/wallet/login", { data: { message, signature } });
  expect(res.status(), await res.text()).toBe(200);
  return { api, wallet: account.address };
}

const WRITES: [string, string][] = [
  ["DELETE", "/api/account/credentials"], ["POST", "/api/account/credentials"], ["POST", "/api/account/login"], ["POST", "/api/account/register"],
  ["POST", "/api/account/wallet/login"], ["POST", "/api/board"], ["POST", "/api/club/trial"], ["DELETE", "/api/codes"], ["POST", "/api/codes"],
  ["POST", "/api/courses"], ["POST", "/api/deals"], ["POST", "/api/developer"], ["POST", "/api/events"], ["POST", "/api/files"], ["POST", "/api/follow"],
  ["POST", "/api/gifts"], ["POST", "/api/groups"], ["POST", "/api/notes"], ["PATCH", "/api/orders"], ["POST", "/api/orders"], ["POST", "/api/packs"],
  ["POST", "/api/pages"], ["PUT", "/api/pages"], ["POST", "/api/pages/handle"], ["PUT", "/api/posts"], ["PUT", "/api/products"], ["POST", "/api/relay/send"],
  ["POST", "/api/relay/sponsor"], ["DELETE", "/api/requests"], ["POST", "/api/requests"], ["POST", "/api/reviews"], ["POST", "/api/stats"], ["POST", "/api/try"],
  ["POST", "/api/wall"],
];
const PRIVATE_READS = ["/api/account/credentials", "/api/account/names", "/api/dashboard", "/api/deals", "/api/developer", "/api/history", "/api/library", "/api/members", "/api/requests", "/api/streams", "/api/codes", "/api/orders", "/api/stats"];
const PUBLIC_READS = [
  "/api/account/challenge", "/api/account/me", "/api/alerts?name=momo", "/api/board?owner=x", "/api/campaigns?owner=x", "/api/club?owner=x", "/api/courses?owner=x",
  "/api/deals/file?id=x", "/api/events?owner=x", "/api/files/x?owner=x", "/api/follow?owner=x", "/api/gifts?code=x", "/api/groups?id=x", "/api/packs?owner=x",
  "/api/pages?handle=%00", "/api/posts?owner=x", "/api/products?owner=x", "/api/recent", "/api/resolve?name=%3Cscript%3E", "/api/reviews?owner=x", "/api/stamps?owner=x",
  "/api/support?owner=x", "/api/trust?payee=x", "/api/try", "/api/v1/members?owner=x", "/api/v1/names/%3Cx%3E", "/api/v1/payments?to=x", "/api/v1/receipts/abc",
  "/api/v1/receipts/99999999", "/api/v1/receipts/-1", "/api/account/wallet/challenge?address=nope",
];
const JUNK = [undefined, "not json", { a: 1 }, { handle: "x".repeat(5000) }, { handle: "<script>alert(1)</script>" }, [], null, 12, { __proto__: { admin: true } }];

test.describe("doors", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop", "the API is the same at every screen size"));

  test("every door refuses a stranger, junk and nonsense with a clear answer and never breaks", async () => {
    test.setTimeout(300_000);
    const api = await pwRequest.newContext({ baseURL: BASE });
    const broken: string[] = [];
    const answer = async (what: string, res: Awaited<ReturnType<APIRequestContext["get"]>>) => {
      const text = await res.text();
      if (res.status() >= 500) broken.push(`${what} -> ${res.status()} ${text.slice(0, 120)}`);
      if (/at [A-Za-z]+ \(|node_modules|\/Users\/|SQLITE_|TypeError|ReferenceError/.test(text)) broken.push(`${what} leaks internals: ${text.slice(0, 120)}`);
      return { status: res.status(), text };
    };
    for (const [method, path] of WRITES) {
      for (const body of JUNK) {
        const res = await api.fetch(path, { method, data: body as never, headers: body === "not json" ? { "content-type": "application/json" } : undefined });
        const { status, text } = await answer(`${method} ${path} ${JSON.stringify(body)?.slice(0, 30)}`, res);
        if (status < 400) broken.push(`${method} ${path} with ${JSON.stringify(body)?.slice(0, 30)} and no session was accepted: ${text.slice(0, 120)}`);
      }
    }
    for (const path of PRIVATE_READS) {
      const { status, text } = await answer(`GET ${path}`, await api.get(path));
      if (status !== 401) broken.push(`GET ${path} with no session answered ${status}: ${text.slice(0, 100)}`);
    }
    for (const path of PUBLIC_READS) await answer(`GET ${path}`, await api.get(path));
    expect(broken).toEqual([]);
  });

  test("a signed-in stranger cannot read, change or delete what belongs to someone else", async () => {
    test.setTimeout(180_000);
    const a = await walletSession();
    const b = await walletSession();
    const handle = uniqueHandle("idr");
    expect((await a.api.post("/api/pages", { data: { handle } })).status()).toBe(200);
    const product = { id: "idor0001", type: "product", title: "Secret file", body: "Only buyers.", price: 300, gives: "text", flexible: false, detail: "", limit: 0, endsAt: "", hidden: false };
    const put = await a.api.put("/api/pages", { data: { displayName: "Owner A", bio: "", theme: "ichigo", showEarnings: false, blocks: [product] } });
    expect(put.status(), await put.text()).toBe(200);
    const secret = await a.api.put("/api/products", { data: { blockId: product.id, kind: "text", secret: "the buyer-only secret text 7f3a" } });
    expect(secret.status(), await secret.text()).toBe(200);
    expect((await a.api.post("/api/codes", { data: { blockId: product.id, code: "OWNERA50", percent: 50 } })).status()).toBeLessThan(300);

    // B reads A's things
    const leaks: string[] = [];
    for (const path of [`/api/products?owner=${a.wallet}&block=${product.id}`, `/api/orders?owner=${a.wallet}&block=${product.id}`, `/api/files/x?owner=${a.wallet}&block=${product.id}`, "/api/codes", "/api/orders", "/api/stats", "/api/members", "/api/developer", "/api/deals", "/api/library", "/api/history"]) {
      const text = await (await b.api.get(path)).text();
      if (text.includes("7f3a") || text.includes("OWNERA50") || text.includes("Owner A")) leaks.push(`${path}: ${text.slice(0, 120)}`);
    }
    expect(leaks, "B saw A's private data").toEqual([]);

    // B tries to change and delete A's things; every write acts on B's own account only
    await b.api.put("/api/pages", { data: { displayName: "Hijacked", handle } });
    await b.api.delete("/api/codes?code=OWNERA50");
    await b.api.put("/api/products", { data: { owner: a.wallet, blockId: product.id, kind: "text", secret: "replaced" } });
    await b.api.post("/api/pages/handle", { data: { handle } });
    const page = await (await a.api.get("/api/account/me")).json();
    expect(JSON.stringify(page)).toContain(handle);
    expect(JSON.stringify(page)).not.toContain("Hijacked");
    const codes = await (await a.api.get("/api/codes")).text();
    expect(codes).toContain("OWNERA50");
    const pub1 = await (await pwRequest.newContext({ baseURL: BASE })).get(`/${handle}`);
    expect(await pub1.text()).not.toContain("Hijacked");
  });
});

test("markup typed into a page shows as words and never runs", async ({ page, problems }) => {
  void problems;
  const a = await walletSession();
  const handle = uniqueHandle("xss");
  await a.api.post("/api/pages", { data: { handle } });
  const evil = `<img src=x onerror="window.__pwned=1">"><script>window.__pwned=2</script>`;
  const res = await a.api.put("/api/pages", {
    data: { displayName: evil.slice(0, 40), bio: evil.slice(0, 160), theme: "ichigo", showEarnings: false, blocks: [{ id: "xss00001", type: "text", title: evil.slice(0, 60), body: evil, hidden: false }] },
  });
  expect(res.status(), await res.text()).toBe(200);
  // a link that would run code is refused with a reason
  const js = await a.api.put("/api/pages", { data: { blocks: [{ id: "xss00002", type: "link", title: "click", url: "javascript:window.__pwned=3", hidden: false }] } });
  expect(js.status()).toBe(400);
  expect(await js.text()).toMatch(/http/);
  let dialog = false;
  page.on("dialog", (d) => { dialog = true; void d.dismiss(); });
  await page.goto(`/${handle}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("window.__pwned=2").first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(dialog).toBe(false);
});

test("the name box takes only what a name can be, and says why", async ({ page, problems }) => {
  void problems;
  await page.goto("/start");
  const box = page.locator("#handle");
  await expect(box).toBeVisible();
  for (const [typed, kept] of [
    ["Momo Cat!", "momocat"],
    ["../../etc", "etc"],
    ["😺😺😺", ""],
    ["<b>hi</b>", "bhib"],
    ["a".repeat(60), "a".repeat(24)],
    ["DROP TABLE", "droptable"],
  ] as const) {
    await box.fill("");
    await box.pressSequentially(typed, { delay: 5 });
    await expect(box).toHaveValue(kept);
  }
  await box.fill("");
  const go = page.getByRole("button", { name: /Claim|Continue|Next|Make/i }).first();
  if (await go.count()) await expect(go).toBeDisabled();
});

test("the amount box takes only money, and a payment the person did not mean is never made", async ({ page, context, problems }) => {
  void problems;
  test.setTimeout(240_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "Other", exact: true }).click();
  const box = page.getByLabel("Amount in dollars");
  await expect(box).toBeVisible();
  for (const [typed, kept] of [["abc", ""], ["-5", "5"], ["1e9", "19"], ["0", "0"]] as const) {
    await box.fill("");
    await box.pressSequentially(typed, { delay: 5 });
    await expect(box).toHaveValue(kept);
  }
  // nothing to pay: the button must not take a zero
  await box.fill("");
  await box.pressSequentially("0");
  const pay = page.getByRole("button", { name: /Smile to pay/ });
  const before = await receiptCount();
  if (await pay.isEnabled()) {
    await pay.click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ })).toBeVisible();
  }
  expect(await receiptCount()).toBe(before);
});

test("Face ID that fails or is cancelled moves no money and can be tried again", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/NotAllowedError|The operation either timed out or was not allowed/);
  test.setTimeout(240_000);
  const { cdp, authenticatorId } = await addPasskeyDevice(context, page, false);
  const before = await receiptCount();
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  const alert = page.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
  await expect(alert).toBeVisible({ timeout: 60_000 });
  const msg = (await alert.textContent()) ?? "";
  expect(msg).not.toMatch(/NotAllowedError|undefined|\[object/);
  expect(await receiptCount()).toBe(before);
  // now Face ID works: the same screen goes on
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
});

test("tapping pay twice pays once, and a lost relayer or chain moves no money and says so", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/Failed to load resource|ERR_FAILED|503|500/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(wallet, "100");
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();

  // the relayer is down
  await page.route("**/api/relay/**", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Busy" }) }));
  const before = await receiptCount();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  const alert = page.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
  await expect(alert).toBeVisible({ timeout: 60_000 });
  expect(await alert.textContent()).not.toMatch(/undefined|\[object|stack|TypeError/);
  expect(await receiptCount()).toBe(before);
  await page.unroute("**/api/relay/**");

  // back up: a double tap makes exactly one payment
  const pay = page.getByRole("button", { name: /Smile to pay/ });
  await pay.dblclick();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(8000);
  expect(await receiptCount()).toBe(before + 1n);

  // back button after paying does not pay again
  await page.goBack();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(3000);
  expect(await receiptCount()).toBe(before + 1n);
});

test("pages that do not exist say so kindly, in plain words", async ({ page, problems, expected }) => {
  void problems;
  expected.push(/404|Failed to load resource/);
  for (const path of ["/no-such-name-zz9", "/r/99999999", "/r/abc", "/q/nope", "/g/nope", "/momo/p/nope", "/momo/club/nope", "/x/y/z/w"]) {
    const res = await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(res?.status() ?? 0, path).toBeLessThan(500);
    expect(text, path).not.toMatch(/undefined|NaN|\[object Object\]|Error:|Application error/);
    expect(text.length, path).toBeGreaterThan(20);
    await expect(page.getByRole("link").first(), `${path} offers a way back`).toBeVisible();
  }
});

test("losing the connection in the middle of paying moves no money, says so, and the payment works once back", async ({ page, context, problems, expected }) => {
  void problems;
  expected.push(/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch/);
  test.setTimeout(300_000);
  await addPasskeyDevice(context, page);
  await page.goto("/anish.qie/pay");
  await page.getByRole("button", { name: "$1", exact: true }).click();
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page).toHaveURL(/\/add-money/, { timeout: 60_000 });
  const wallet = (await page.getByTestId("address").textContent())!.trim() as Address;
  await sendQie(wallet, "100");
  await expect(page.getByTestId("pocket")).toContainText("The money arrived", { timeout: 30_000 });
  await page.getByRole("link", { name: "Back to pay" }).click();
  await expect(page.getByRole("button", { name: /Smile to pay/ })).toBeEnabled({ timeout: 30_000 });

  const before = await receiptCount();
  // the phone drops off the network the moment the payment is sent
  await page.route("**/api/relay/**", async (r) => {
    await context.setOffline(true);
    await r.abort("internetdisconnected");
  });
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  const alert = page.locator('[role="alert"]:not(#__next-route-announcer__)').filter({ hasText: /\S/ });
  await expect(alert).toBeVisible({ timeout: 60_000 });
  expect(await alert.textContent()).toMatch(/connection|reach|try again/i);
  expect(await receiptCount()).toBe(before);

  await page.unroute("**/api/relay/**");
  await context.setOffline(false);
  await page.getByRole("button", { name: /Smile to pay/ }).click();
  await expect(page.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 90_000 });
  expect(await receiptCount()).toBe(before + 1n);
});

test("two tabs and a lost session: signing out in one tab stops the other, and an expired session asks to sign in again", async ({ browser }) => {
  test.setTimeout(120_000);
  const a = await walletSession();
  const handle = uniqueHandle("tab");
  await a.api.post("/api/pages", { data: { handle } });
  const state = await a.api.storageState();
  const context = await browser.newContext({ storageState: state });
  const one = await context.newPage();
  const two = await context.newPage();
  await one.goto("/app");
  await two.goto("/app");
  await expect(one.getByText(handle).first()).toBeVisible({ timeout: 30_000 });
  await expect(two.getByText(handle).first()).toBeVisible({ timeout: 30_000 });

  // sign out from the first tab
  const out = await one.request.delete("/api/account/me");
  expect(out.status()).toBeLessThan(300);
  // the second tab can no longer act as the owner
  const write = await two.request.put("/api/pages", { data: { displayName: "after sign out", bio: "", theme: "ichigo", showEarnings: false, blocks: [] } });
  expect(write.status()).toBe(401);
  await two.reload();
  await expect(two.getByRole("heading", { name: "Sign in" })).toBeVisible({ timeout: 30_000 });

  // a forged or stale session cookie is treated as no session
  await context.clearCookies();
  await context.addCookies([{ name: "tn_session", value: "eyJ3YWxsZXQiOiIweDAwIn0.forged", url: BASE }]);
  const forged = await two.request.get("/api/dashboard");
  expect(forged.status()).toBe(401);
  await two.goto("/app");
  await expect(two.getByRole("heading", { name: "Sign in" })).toBeVisible({ timeout: 30_000 });
  await context.close();
});
