import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Tapname, type WebhookEvent, verifyWebhook } from "../../sdk/tapname.mjs";
import { addPasskeyDevice, expect, sendQie, test, uniqueHandle } from "./helpers";

/**
 * Another app takes a payment, following the developer guide to the letter and using the developer kit:
 * make a checkout link, send the customer, check the order on the server, and receive a signed webhook.
 */
test("hosted checkout, the public API and signed webhooks, used as the guide says", async ({ page, context, browser, problems, expected, shot }, info) => {
  void problems;
  void shot;
  expected.push(/status of 40[14]/);
  test.setTimeout(300_000);

  // the other app: a shop with a thank-you page and a webhook receiver, on its own address
  const hooks: { body: string; header: string | undefined }[] = [];
  const shop = createServer((req, res) => {
    if (req.method === "POST" && req.url === "/hook") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        hooks.push({ body, header: req.headers["tapname-signature"] as string | undefined });
        res.writeHead(200).end("ok");
      });
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<!doctype html><title>Sticker shop</title><h1>Thank you for your order</h1>");
  });
  await new Promise<void>((done) => shop.listen(0, "127.0.0.1", done));
  const shopUrl = `http://127.0.0.1:${(shop.address() as AddressInfo).port}`;
  const tap = new Tapname("http://localhost:3210");

  // the shop owner has a page and sets the webhook
  await addPasskeyDevice(context, page);
  const handle = uniqueHandle("store");
  await page.goto(`/start?name=${handle}`);
  await page.getByRole("button", { name: "Claim it with Face ID" }).click();
  await page.getByRole("button", { name: "Lock it with Face ID" }).click();
  await expect(page).toHaveURL(/\/app\?welcome=1/, { timeout: 30_000 });
  await page.goto("/app/developers");
  await page.getByLabel("Address (https)").fill(`${shopUrl}/hook`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. New payments will be sent there.")).toBeVisible();
  await page.getByRole("button", { name: "Send a test" }).click();
  await expect(page.getByText("Test sent. Your server answered 200.")).toBeVisible();
  await page.getByRole("button", { name: "Show" }).click();
  const secret = (await page.getByTestId("secret").textContent())!;
  expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
  const ping = await verifyWebhook({ body: hooks[0].body, header: hooks[0].header, secret });
  expect(ping.type).toBe("ping");
  await page.screenshot({ path: `e2e/shots/${info.project.name}/190-developers.png`, fullPage: true });

  // step 1 of the guide: a checkout link
  const order = `A-${Date.now()}`;
  const url = tap.checkoutUrl({ name: handle, cents: 1200, order, back: `${shopUrl}/thanks`, label: "Sticker pack" });
  expect(await tap.isPaid({ payee: handle, order, cents: 1200 })).toBe(false);
  const who = await tap.name(handle);
  expect(who.hasPage).toBe(true);

  // the customer pays
  const cc = await browser.newContext({ ...info.project.use });
  const customer = await cc.newPage();
  await addPasskeyDevice(cc, customer);
  await customer.goto(url);
  await expect(customer.getByRole("heading", { name: "Sticker pack" })).toBeVisible();
  await expect(customer.getByText(`Order ${order} · from ${new URL(shopUrl).host}`)).toBeVisible();
  await customer.screenshot({ path: `e2e/shots/${info.project.name}/191-checkout.png`, fullPage: true });
  await customer.getByRole("button", { name: "Smile to pay $12.00" }).click();
  await expect(customer).toHaveURL(/\/add-money/);
  await sendQie((await customer.getByTestId("address").textContent())!.trim() as `0x${string}`, "400");
  await expect(customer.getByTestId("pocket")).toContainText("The money arrived", { timeout: 20_000 });
  await customer.getByRole("link", { name: "Back to pay" }).click();
  await expect(customer.getByText(`Order ${order} · from ${new URL(shopUrl).host}`)).toBeVisible();
  await customer.getByRole("button", { name: "Smile to pay $12.00" }).click();
  await expect(customer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await customer.screenshot({ path: `e2e/shots/${info.project.name}/192-return.png`, fullPage: true });
  await customer.getByTestId("return").click();
  await expect(customer.getByRole("heading", { name: "Thank you for your order" })).toBeVisible();
  const landed = new URL(customer.url());
  expect(landed.origin).toBe(shopUrl);
  expect(landed.searchParams.get("order")).toBe(order);
  const receiptId = Number(landed.searchParams.get("receipt"));

  // step 2 of the guide: the shop's server checks the order
  expect(await tap.isPaid({ payee: handle, order, cents: 1200 })).toBe(true);
  const payment = await tap.payment({ payee: handle, order });
  expect(payment.receipts.map((r) => r.id)).toEqual([receiptId]);
  expect(payment.payee).toBe(who.payee);
  const receipt = await tap.receipt(receiptId);
  expect(receipt.ref).toBe(payment.ref);
  expect(receipt.payee.toLowerCase()).toBe(who.payee.toLowerCase());
  // the same answer by address, and from a browser on another site
  expect((await tap.payment({ payee: who.payee, order })).paidUsdCents).toBe(payment.paidUsdCents);
  const cors = await page.request.get(`/api/v1/payments?payee=${handle}&order=${order}`);
  expect(cors.headers()["access-control-allow-origin"]).toBe("*");

  // step 3 of the guide: the signed webhook arrives, once
  await expect.poll(() => hooks.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const event = (await verifyWebhook({ body: hooks[1].body, header: hooks[1].header, secret })) as Extract<WebhookEvent, { type: "payment.received" }>;
  expect(event.type).toBe("payment.received");
  expect(event.receipt.id).toBe(receiptId);
  expect(event.receipt.ref).toBe(payment.ref);
  await expect(verifyWebhook({ body: hooks[1].body.replace(String(receiptId), "1"), header: hooks[1].header, secret })).rejects.toThrow(/does not match/);
  await page.reload();
  await expect(page.getByTestId("delivery")).toContainText("delivered (200)");

  // ── hostile cases ──
  // a customer who edits the price pays less, and the shop's check says no
  const cheap = `B-${Date.now()}`;
  await customer.goto(tap.checkoutUrl({ name: handle, cents: 1200, order: cheap }).replace("amount=1200", "amount=50"));
  await customer.getByRole("button", { name: "Smile to pay $0.50" }).click();
  await expect(customer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  expect((await tap.payment({ payee: handle, order: cheap })).paid).toBe(true);
  expect(await tap.isPaid({ payee: handle, order: cheap, cents: 1200 })).toBe(false);
  // a receipt cannot be dressed up to send people somewhere for an order it did not pay
  await customer.goto(`/r/${receiptId}?new=1&order=SOMETHING-ELSE&back=${encodeURIComponent(`${shopUrl}/thanks`)}`);
  await expect(customer.getByRole("heading", { name: /Receipt No\./ })).toBeVisible();
  await expect(customer.getByTestId("return")).toHaveCount(0);
  await customer.goto(`/r/${receiptId}?new=1&order=${order}&back=${encodeURIComponent("javascript:alert(1)")}`);
  await expect(customer.getByTestId("return")).toHaveCount(0);
  await customer.goto(`/r/${receiptId}?new=1&order=${order}&back=${encodeURIComponent("http://evil.example/")}`);
  await expect(customer.getByTestId("return")).toHaveCount(0);
  // a checkout link built wrong says what is wrong with it, and offers nothing to pay
  for (const [bad, why] of [[`/${handle}/checkout?amount=1200`, "The order in this payment link is not valid"], [`/${handle}/checkout?amount=49&order=x`, "The amount in this payment link"], [`/${handle}/checkout?amount=1200&order=a%20b`, "The order in this payment link is not valid"]] as const) {
    await customer.goto(bad);
    await expect(customer.getByRole("heading", { name: "This payment link cannot be used" })).toBeVisible();
    await expect(customer.locator("p[role=alert]")).toContainText(why);
    await expect(customer.getByRole("button", { name: /Smile to pay/ })).toHaveCount(0);
  }
  // webhook settings belong to the signed-in owner only
  expect(await customer.evaluate(async () => (await fetch("/api/developer")).status)).toBe(200);
  expect(await customer.evaluate(async () => (await (await fetch("/api/developer")).json()).webhook)).toBeNull();
  const anon = await browser.newContext({ ...info.project.use });
  expect((await anon.request.get("/api/developer")).status()).toBe(401);
  await anon.close();

  // removing the webhook stops the messages
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Removed. Nothing more will be sent.")).toBeVisible();
  const before = hooks.length;
  await customer.goto(tap.checkoutUrl({ name: handle, cents: 100, order: `C-${Date.now()}` }));
  await customer.getByRole("button", { name: "Smile to pay $1.00" }).click();
  await expect(customer.getByRole("heading", { name: "Paid! Yay!" })).toBeVisible({ timeout: 60_000 });
  await tap.payment({ payee: handle, order: cheap });
  await customer.waitForTimeout(1500);
  expect(hooks.length).toBe(before);

  // the guide itself opens and names the three steps
  await customer.goto("/developers");
  await expect(customer.getByRole("heading", { name: "2. Check that the order was paid" })).toBeVisible();
  await cc.close();
  shop.close();
});
