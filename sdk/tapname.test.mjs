import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { Tapname, TapnameError, verifyWebhook } from "./tapname.mjs";

const tap = new Tapname("https://tap.example/some/path", { fetch: async () => new Response("{}") });

test("checkoutUrl builds the address and carries the order and return address", () => {
  const u = new URL(tap.checkoutUrl({ name: "Mochi", cents: 1200, order: "A-1001", back: "https://shop.example/thanks?x=1", label: "Sticker pack" }));
  assert.equal(u.origin, "https://tap.example");
  assert.equal(u.pathname, "/mochi/checkout");
  assert.equal(u.searchParams.get("amount"), "1200");
  assert.equal(u.searchParams.get("order"), "A-1001");
  assert.equal(u.searchParams.get("back"), "https://shop.example/thanks?x=1");
  assert.equal(u.searchParams.get("label"), "Sticker pack");
});

test("checkoutUrl refuses bad input before a customer is sent anywhere", () => {
  const ok = { name: "mochi", cents: 500, order: "A1" };
  for (const bad of [{ cents: 49 }, { cents: 50_001 }, { cents: 5.5 }, { order: "" }, { order: "a b" }, { order: "x".repeat(65) }, { name: "a/b" }, { back: "http://shop.example/" }, { back: "javascript:alert(1)" }]) {
    assert.throws(() => tap.checkoutUrl({ ...ok, ...bad }), (e) => e instanceof TapnameError || e instanceof TypeError, JSON.stringify(bad));
  }
  assert.ok(tap.checkoutUrl({ ...ok, back: "http://localhost:3000/done" }));
});

test("isPaid compares the total with the price, allowing a small drift", async () => {
  const reply = (paidUsdCents, paid = true) => new Tapname("https://tap.example", { fetch: async () => Response.json({ paid, paidUsdCents, receipts: [] }) });
  assert.equal(await reply(1200).isPaid({ payee: "mochi", order: "A1", cents: 1200 }), true);
  assert.equal(await reply(1141).isPaid({ payee: "mochi", order: "A1", cents: 1200 }), true);
  assert.equal(await reply(1139).isPaid({ payee: "mochi", order: "A1", cents: 1200 }), false);
  assert.equal(await reply(0, false).isPaid({ payee: "mochi", order: "A1", cents: 1200 }), false);
});

test("errors from the API carry the status and the message", async () => {
  const failing = new Tapname("https://tap.example", { fetch: async () => Response.json({ error: "No such receipt." }, { status: 404 }) });
  await assert.rejects(failing.receipt(7), (e) => e instanceof TapnameError && e.status === 404 && e.message === "No such receipt.");
});

const secret = "whsec_test";
const body = JSON.stringify({ type: "payment.received", receipt: { id: 5, usdCents: 1200 } });
const header = (t, b = body, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;

test("verifyWebhook accepts a genuine message", async () => {
  const event = await verifyWebhook({ body, header: header(1000), secret, now: 1010 });
  assert.equal(event.receipt.id, 5);
});

test("verifyWebhook refuses a changed body, a wrong secret, an old message and a missing header", async () => {
  await assert.rejects(verifyWebhook({ body: body.replace("1200", "9999"), header: header(1000), secret, now: 1010 }), /does not match/);
  await assert.rejects(verifyWebhook({ body, header: header(1000, body, "whsec_other"), secret, now: 1010 }), /does not match/);
  await assert.rejects(verifyWebhook({ body, header: header(1000), secret, now: 1000 + 301 }), /too old/);
  // the time is part of what is signed, so it cannot be moved forward to dodge the age check
  await assert.rejects(verifyWebhook({ body, header: header(1000).replace("t=1000", "t=1300"), secret, now: 1301 }), /does not match/);
  for (const h of [null, "", "v1=abc", "t=1000"]) await assert.rejects(verifyWebhook({ body, header: h, secret, now: 1010 }), /missing or malformed/);
});
