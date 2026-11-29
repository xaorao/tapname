# Paying in QUSDC from the app

Plan written before the code, as `BUILD_GUIDE.md` asks.

## Product judgement

1. **What a user expects.** Someone who holds dollars (QUSDC) pays in dollars, without converting first. Someone who wants to be paid in dollars, not in a coin whose price moves, can say so once and receive dollars from people who only hold QIE.
2. **Strongest existing versions.** Cash App and Venmo (the payer pays from whatever balance they hold); Stripe (the seller chooses the currency they settle in); Coinbase Commerce (the buyer pays in what they hold, the merchant receives the stable coin).
3. **Chosen approach.** No contract change: the checkout already has `payQusdc` and `paySwap`, the relayer already allows both, and receipts already record the token. Two additions on the one pay screen:
   - **Pay with:** QIE (default) or QUSDC, shown only when the payer holds enough QUSDC. One approval with a passkey (approve and pay are joined); two confirmations from a browser wallet.
   - **Receive in dollars:** a page setting. When it is on, a payer who pays with QIE has it swapped to the exact QUSDC price inside the same payment, up to the checkout's 20 QUSDC limit, with the swap cost shown before approving. Above the limit, or if the swap would cost more than the bound, the screen says so and the payment goes in QIE.
4. **Quality criteria.** The amount approved is exact and shown in the token that moves. The payee receives exactly the price in QUSDC when they asked for dollars. No new balance, no new checkout, no new receipt kind. Held payments (bookings, campaigns, streams) stay in QIE, said plainly, because those contracts hold native QIE only.

## Facts

| Fact | Label | Source |
| --- | --- | --- |
| `payQusdc` and `paySwap` work on mainnet through our checkout | VERIFIED | receipts 7 and 8 |
| The relayer allows `approve` on QUSDC and `payQusdc`/`paySwap` on the checkout | VERIFIED | `app/src/server/policy.ts` |
| Receipts and the indexer value QUSDC at one cent per 10,000 units | VERIFIED | `app/src/server/indexer.ts` line 121 |
| A swap above 20 QUSDC is refused; a quote more than 8% above the feed is refused | VERIFIED | `contracts/src/Checkout.sol`, mainnet settings |
| About 300 QUSDC is held by people on QIE | VERIFIED earlier | `qie/notes/05-limits-and-reality.md` |

## Tests required

A payer holding QUSDC pays a page in QUSDC with one approval, and the receipt shows QUSDC; a payer without enough QUSDC is not offered it; a page that receives in dollars is paid by a QIE holder and receives exactly the price in QUSDC, with any unspent QIE back to the payer; a price above 20 dollars to such a page goes in QIE with the reason shown; a wallet user pays in QUSDC with two confirmations.
