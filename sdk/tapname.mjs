/**
 * Tapname developer kit. One file, no dependencies. Works in Node 18 or newer and in browsers
 * (verifyWebhook needs Node, because a signing secret must never be in a browser).
 *
 *   import { Tapname } from "./tapname.mjs";
 *   const tap = new Tapname("https://your-tapname-host");
 *   const url = tap.checkoutUrl({ name: "mochi", cents: 1200, order: "A-1001", back: "https://shop.example/thanks" });
 *   // ...send the customer to url; when they come back:
 *   const { paid, paidUsdCents } = await tap.payment({ payee: "mochi", order: "A-1001" });
 */

const ORDER = /^[A-Za-z0-9_-]{1,64}$/;
const NAME = /^[a-zA-Z0-9.-]{1,70}$/;

export class TapnameError extends Error {
  /** @param {string} message @param {number} status */
  constructor(message, status) {
    super(message);
    this.name = "TapnameError";
    this.status = status;
  }
}

export class Tapname {
  /**
   * @param {string} host The address the product is served from, such as "https://tapname.example".
   * @param {{ fetch?: typeof fetch }} [options]
   */
  constructor(host, options = {}) {
    const u = new URL(host);
    this.origin = u.origin;
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * The address to send a customer to so they can pay.
   * @param {{ name: string, cents: number, order: string, back?: string, label?: string }} p
   *   name: who is paid, a `.qie` name or a page name. cents: the price in US cents, 50 to 50000.
   *   order: your own id for this order. back: where the customer returns to; it receives ?receipt= and ?order=.
   *   label: a short title shown on the pay screen.
   */
  checkoutUrl({ name, cents, order, back, label }) {
    if (!NAME.test(name)) throw new TapnameError("name must be a .qie name or a page name", 400);
    if (!Number.isInteger(cents) || cents < 50 || cents > 50_000) throw new TapnameError("cents must be a whole number from 50 to 50000", 400);
    if (!ORDER.test(order)) throw new TapnameError("order must be 1 to 64 letters, digits, - or _", 400);
    const q = new URLSearchParams({ amount: String(cents), order });
    if (back) {
      const b = new URL(back);
      if (b.protocol !== "https:" && !(b.protocol === "http:" && (b.hostname === "localhost" || b.hostname === "127.0.0.1"))) throw new TapnameError("back must be an https address", 400);
      q.set("back", b.toString());
    }
    if (label) q.set("label", label.slice(0, 60));
    return `${this.origin}/${encodeURIComponent(name.toLowerCase())}/checkout?${q}`;
  }

  /** Who a name pays. @param {string} name */
  name(name) {
    if (!NAME.test(name)) throw new TapnameError("name must be a .qie name or a page name", 400);
    return this.#get(`/api/v1/names/${encodeURIComponent(name)}`);
  }

  /** One receipt by its number. @param {number|string} id */
  async receipt(id) {
    if (!/^[0-9]{1,12}$/.test(String(id))) throw new TapnameError("id must be a receipt number", 400);
    return (await this.#get(`/api/v1/receipts/${id}`)).receipt;
  }

  /**
   * Whether an order has been paid. Compare paidUsdCents with your price before handing anything over; the
   * dollar figure is an estimate made when the payment was recorded, so allow a few percent.
   * @param {{ payee: string, order: string }} p
   */
  payment({ payee, order }) {
    if (!ORDER.test(order)) throw new TapnameError("order must be 1 to 64 letters, digits, - or _", 400);
    return this.#get(`/api/v1/payments?${new URLSearchParams({ payee, order })}`);
  }

  /**
   * True when the order is paid for at least `cents`, allowing `tolerance` (0.05 is 5%) for price movement.
   * @param {{ payee: string, order: string, cents: number, tolerance?: number }} p
   */
  async isPaid({ payee, order, cents, tolerance = 0.05 }) {
    const p = await this.payment({ payee, order });
    return p.paid && p.paidUsdCents >= Math.ceil(cents * (1 - tolerance));
  }

  /** @param {string} path */
  async #get(path) {
    const res = await this.fetch(`${this.origin}${path}`, { headers: { accept: "application/json" } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new TapnameError(json.error || `request failed with ${res.status}`, res.status);
    return json;
  }
}

/**
 * Checks that a webhook message came from Tapname and was not changed, and returns it parsed.
 * Throws if the signature is wrong or the message is older than `maxAgeSeconds`.
 * @param {{ body: string, header: string | null | undefined, secret: string, maxAgeSeconds?: number, now?: number }} p
 *   body: the request body exactly as received, before any JSON parsing. header: the Tapname-Signature header.
 */
export async function verifyWebhook({ body, header, secret, maxAgeSeconds = 300, now = Math.floor(Date.now() / 1000) }) {
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const parts = Object.fromEntries(String(header ?? "").split(",").map((kv) => kv.trim().split("=")));
  const t = Number(parts.t);
  const given = String(parts.v1 ?? "");
  if (!Number.isInteger(t) || !/^[0-9a-f]{64}$/.test(given)) throw new TapnameError("the signature header is missing or malformed", 400);
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(given))) throw new TapnameError("the signature does not match", 401);
  if (Math.abs(now - t) > maxAgeSeconds) throw new TapnameError("the message is too old", 401);
  return JSON.parse(body);
}
