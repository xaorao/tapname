import { env } from "@/server/env";
import type { Metadata } from "next";
import Link from "next/link";
import { DocCard, DocPage } from "@/components/DocPage";

export const metadata: Metadata = { title: "For developers", description: "Take payments by name in your own app: hosted checkout, a public API and signed webhooks." };

const Code = ({ children }: { children: string }) => (
  <pre className="mono" style={{ fontSize: 13, lineHeight: 1.5, overflowX: "auto", background: "#fff", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 14, padding: 12, margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
    <code>{children}</code>
  </pre>
);

/** How another app takes payments through the product. Every example on this page is run by the test suite. */
export default function DevelopersPage() {
  // The real address of this site, so every example can be copied and run as it is.
  const SITE = env.origins[0];
  return (
    <DocPage jp="かいはつしゃ" title="Take payments by name in your app" lede="Send your customer to a pay screen, they approve with their face, and the money reaches the named owner in the same transaction. You check the receipt and hand over the goods. There are no API keys, because everything you read is already public on the chain.">
      <DocCard title="1. Send the customer to checkout" tint="bg-cream">
        <p>Build one link with the name to pay, the price in US cents, your own order id, and where to come back to.</p>
        <Code>{`${SITE}/mochi/checkout?amount=1200&order=A-1001&back=https://shop.example/thanks`}</Code>
        <p>
          <strong>amount</strong>: 50 to 50000 (US cents). <strong>order</strong>: 1 to 64 letters, digits, - or _. <strong>back</strong>: an https address; the customer returns to it with <code>?receipt=</code> and <code>?order=</code> added. <strong>label</strong> (optional): a title for the pay screen.
        </p>
        <p>The pay screen opens as its own page, never inside a frame, so your customer always sees whose address they are approving on.</p>
      </DocCard>

      <DocCard title="2. Check that the order was paid">
        <p>Do this on your server before handing anything over. Never trust the return address alone: anyone can type it.</p>
        <Code>{`GET /api/v1/payments?payee=mochi&order=A-1001

{
  "payee": "0x…",
  "order": "A-1001",
  "ref": "0x…",
  "paid": true,
  "paidUsdCents": 1200,
  "receipts": [{ "id": 42, "payer": "0x…", "payee": "0x…", "token": "0x000…000",
                 "amount": "75800000000000000000", "usdCents": 1200, "ref": "0x…",
                 "time": 1790000000, "txHash": "0x…", "source": "0x…", "explorer": "https://…" }]
}`}</Code>
        <p>Compare <code>paidUsdCents</code> with your price and allow about 5%: the dollar figure is an estimate made when the payment was recorded, while <code>amount</code> is exact.</p>
        <p>You do not have to trust this API. The receipt is on the chain: call <code>get(id)</code> on the Receipts contract listed on the <Link href="/proof">proof page</Link> and check the payee, the amount and the reference yourself.</p>
      </DocCard>

      <DocCard title="3. Hear about payments as they happen" tint="bg-cream">
        <p>Set a webhook address in the app under Money, then Developers. Each payment to you is sent there as JSON, signed with your secret.</p>
        <Code>{`POST https://your-server.example/tapname
Tapname-Signature: t=1790000000,v1=<hex>

{ "type": "payment.received", "id": "evt_17", "created": 1790000000, "receipt": { …as above… } }`}</Code>
        <p>The signature is HMAC-SHA256 of <code>t + &quot;.&quot; + body</code> with your secret, in hex. Refuse a message whose signature does not match or whose time is more than five minutes old. Answer with any 2xx status. A failed delivery is tried again five times over about three hours, so make your handler safe to run twice for the same receipt.</p>
      </DocCard>

      <DocCard title="The developer kit">
        <p>One file with no dependencies, in the <code>sdk</code> folder of the repository.</p>
        <Code>{`import { Tapname, verifyWebhook } from "./tapname.mjs";

const tap = new Tapname("${SITE}");
const url = tap.checkoutUrl({ name: "mochi", cents: 1200, order: "A-1001", back: "https://shop.example/thanks" });

// when the customer comes back, on your server:
if (await tap.isPaid({ payee: "mochi", order: "A-1001", cents: 1200 })) shipIt();

// in your webhook handler, with the raw request body:
const event = await verifyWebhook({ body, header: req.headers["tapname-signature"], secret });`}</Code>
      </DocCard>

      <DocCard title="Other calls" tint="bg-cream">
        <Code>{`GET /api/v1/names/mochi        who a name pays: { name, payee, qieName, hasPage, displayName, paymentsReceived }
GET /api/v1/receipts/42        one receipt by its number: { receipt }
GET /api/v1/members?payee=mochi&account=0x…
                               is this account a paid-up member of mochi's clubs: { member, seats: [{ clubTitle, seat, until }] }`}</Code>
        <p>The members call is what a bot uses to open a Discord or Telegram group to members: ask the person for their account address, have them prove it is theirs however your bot does that, then check it here.</p>
        <p>All calls can be made from a browser on any site. A 503 answer means the network or our copy of it is a moment behind: ask again shortly. They return only what is public: no notes, and nothing about anyone who chose not to be named.</p>
      </DocCard>

      <DocCard title="A button for a website">
        <p>For a plain pay button with no order to track, the page owner copies a one-line script from the app: Share, then &ldquo;More ways to be found&rdquo;.</p>
      </DocCard>

      <DocCard title="Limits" tint="bg-butter">
        <p>One checkout is at most $500. Prices are set in US cents and paid in QIE at the rate shown to the payer. The same order id can be paid more than once; the payments call returns every receipt and their total. Webhooks are retried only while the product is receiving traffic. There is no sandbox on the QIE test network, because names and the exchange do not exist there.</p>
      </DocCard>
    </DocPage>
  );
}
