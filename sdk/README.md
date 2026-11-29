# Tapname developer kit

One file, no dependencies. Take a payment by name on QIE from your own app: send the customer to a hosted pay screen, check the order on your server, and receive a signed webhook.

```js
import { Tapname, verifyWebhook } from "./tapname.mjs";

const tap = new Tapname("https://YOUR-TAPNAME-HOST");

// 1. send the customer to pay
const url = tap.checkoutUrl({ name: "mochi", cents: 1200, order: "A-1001", back: "https://shop.example/thanks" });

// 2. on your server, before handing anything over
if (await tap.isPaid({ payee: "mochi", order: "A-1001", cents: 1200 })) ship();

// 3. in your webhook handler, with the raw request body
const event = await verifyWebhook({ body, header: req.headers["tapname-signature"], secret: process.env.TAPNAME_WEBHOOK_SECRET });
```

| Call | What it does |
| --- | --- |
| `checkoutUrl({ name, cents, order, back?, label? })` | The address of the pay screen. `cents` is 50 to 50000. |
| `payment({ payee, order })` | Every receipt for an order and their total in US cents. |
| `isPaid({ payee, order, cents, tolerance? })` | True when the total covers the price, allowing 5% for price movement. |
| `receipt(id)` | One receipt by its number. |
| `name(name)` | Who a name pays. |
| `verifyWebhook({ body, header, secret })` | Checks the signature and age of a webhook message and returns it parsed. Node only. |

Never trust the return address alone: anyone can type it. Always call `isPaid` or read the receipt from the chain.

Tests: `node --test` (6 tests). The full flow is also run in a real browser by `app/e2e/developer.spec.ts`.
