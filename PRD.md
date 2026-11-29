# Product requirements

The product name is not decided. This document calls it "the product".

## 1. What it is

**Pay anyone by name, with your face. No wallet app, no seed phrase, no gas.**

Every person gets a page at `yourname.qie` that shows who they are and takes money. A visitor taps an amount, confirms with Face ID or a fingerprint, and the owner is paid in the same transaction. Both sides keep a receipt that anyone can check.

The page is where it lives. The passkey payment is why it is new.

### The one guarantee

Money sent to a name reaches its owner in the same transaction. The product never holds it, and nobody, including us, can freeze it, redirect it or take it back.

This is enforced by the contract: the checkout holds no balance, has no owner, no pause, no upgrade and no withdrawal function.

### Why this and not "a link page with crypto tips"

That idea has been built many times outside QIE and keeps dying (`research/field/README.md`). Every one of them asked the visitor to already own crypto and a wallet. On QIE, three things together remove that:

- A passkey check that runs on-chain, which no other hackathon entry uses.
- Gas so cheap that we can pay it for everyone: about $0.00005 a payment.
- A name system the chain's own team wants people to use.

## 2. Who it is for

| Person | What they want | What they use today |
| --- | --- | --- |
| Creator with an audience | One link that earns: tips, products, memberships | Linktree plus Buy Me a Coffee plus Gumroad plus Patreon |
| Freelancer or coach | Get booked and get paid without chasing | Calendly, Topmate, PayPal.Me |
| Small shop or stall | A QR code that takes payment and builds repeat custom | Venmo or Cash App QR, paper stamp cards |
| Friend or flatmate | Pay, request and split by name | Cash App, Venmo, Splitwise |
| Supporter or buyer | Pay in seconds, get the thing, have proof | Whatever the creator picked |

The first users are creators and freelancers who are already in crypto or sell to people who are. They bring their own audience, which is how every product in the research grew.

## 3. The problems it answers

From the 24 product studies (`research/README.md`):

1. **Money is held and accounts are closed without reasons.** The most repeated complaint across Cash App, Venmo, PayPal, Wise, Topmate, Buy Me a Coffee, Splitwise and GoFundMe.
2. **Fees are high or hidden.** About 9% on a small tip on Buy Me a Coffee, 10% plus extras on Patreon, 10% plus $0.50 on Gumroad, 20% on Fanvue.
3. **Payment processors are gatekeepers.** Stripe and PayPal block creators on day one, exclude whole countries and set content rules.
4. **Payouts are slow.**
5. **No recourse when the other side does not deliver, and no proof that anyone is real.**
6. **The platform can change the deal.**
7. **A creator needs four or five tools** that do not know about each other.
8. **Passwords and logins fail.** Reset links that expire, verification emails that never arrive.

## 4. The kernel

Everything in the product is one of six things. A new feature is a new block type, never a new app.

| Piece | What it is | Rule |
| --- | --- | --- |
| **Name** | `yourname.qie` | The page address and the pay address. Resolved on-chain through QIE's name registry. |
| **Account** | A contract account controlled by the user's passkey, or the user's own wallet | A passkey user never sees a seed phrase. A wallet user connects as usual. Both are first-class. |
| **Page** | An ordered list of blocks plus a look | One page model for every kind of user. |
| **Block** | A link, tip box, product, tier, booking, event, goal, post | Each block type declares what it shows, what it sells and what a payment unlocks. |
| **Checkout** | One pay screen and one payment contract | Shows who is paid, the amount, every fee and the net before commit. Pays the owner in the same transaction. Holds nothing. |
| **Receipt** | An on-chain record of a payment | Unlocks content, proves membership, permits a review, appears on the supporter wall, counts toward levels. |

Rules that are not negotiable:

- No block has its own checkout, its own balance or its own login.
- Nothing is unlocked by anything other than a receipt.
- The checkout holds no money. Blocks that must hold money until something happens (bookings, requests, funding goals) use a separate escrow contract with the same no-owner rule.
- Our relayer pays gas only for calls on a fixed list, and can never move a user's money.

### Money

- Prices are shown in dollars.
- The default payment is **native QIE**, because that is what people can actually get: it is on eight exchanges. A direct card purchase is not confirmed. QUSDC is an option, not the default; about 300 QUSDC is in people's hands.
- A payer may pay a QUSDC price with QIE through a swap inside checkout **only up to a cap** (about $20, where the cost is under 1%). Above the cap the payer pays in the token asked for.
- Every swap is bounded by the price feed and refused if the feed is stale.

## 5. Experience principles

1. **The payer needs nothing installed.** A browser and a face or fingerprint. (Breaks the pattern that killed earlier crypto tip pages.)
2. **Claiming a name is the first action**, with a live availability check. (Linktree, Cash App, PayPal.Me.)
3. **A live page in under two minutes.** Nothing about banks, ID or tax before launch. (Gumroad, Luma, GoFundMe.)
4. **A live phone preview** beside every edit. (Linktree.)
5. **Costs before commitment.** Fee, net amount and what becomes public, on the pay screen. (Wise, Cash App.)
6. **Know who you are paying.** Name, photo, how long the name has existed, how many payments it has received, and a clear notice when it is new. Warn, never block. (Venmo and Cash App complaints; QIE's own slogan.)
7. **Every empty screen says the next action.** (GoFundMe, Linktree.)
8. **The page looks like its owner, not like us.** No forced logo. (Linktree complaint.)
9. **Share at the moment of launch**, with ready-made text and a QR code. (GoFundMe.)
10. **Something to come back for.** A streak, a level, a wall, a thank-you. (Duolingo, Skool, Buy Me a Coffee.)
11. **Say plainly what is public.** Every payment can be seen by anyone. The pay screen says so.
12. **Plain words, short screens, one job per screen. Works with a screen reader, in dark mode, on a slow phone.**

## 6. Features

The complete list, with sources and QIE status for each item, is `FEATURES.md` (181 features, ids A1 to M5). All of it is in scope. The tiers below put the work in dependency order. They remove nothing.

### Tier 1: the kernel

| Capability | Feature ids |
| --- | --- |
| Claim, show and verify a name | A1 to A8, A10, A11 |
| Passkey account, wallet sign-in, gas paid by us, no account for payers | B1, B2, B4 to B9, B11 |
| Build a page with a live preview | C1 to C12, C14 to C16 |
| One checkout that shows every fee and pays the owner at once | D3 to D6, D8, D17 |
| The receipt | E6, F7, D17 |

### Tier 2: getting paid

| Capability | Feature ids |
| --- | --- |
| Tip box with messages, a supporter wall and replies | D1, D2, D7, D12, D13, D15, D18, D19, J4 |
| Pay by name, link or QR; request money; pay someone who has not joined | D8 to D11, D16, H1 to H3, J16 |
| Goals | D14 |
| Share and QR, share cards, public earnings | J1 to J3, J12, J13 |

### Tier 3: selling and access

| Capability | Feature ids |
| --- | --- |
| Digital products, paid links, physical goods, wishlists, invoices, licence keys | E1 to E7, E13, E16 to E20 |
| Memberships and members-only posts | F1 to F9, F16 to F18 |
| Bookings, paid messages, requests and commissions (escrow) | E8 to E12 |
| Splits and affiliates paid in the same transaction | E14, E15 |
| Events and tickets | G1 to G5, F15 |

### Tier 4: trust

| Capability | Feature ids |
| --- | --- |
| Protected payments and milestone release | H11, G8, G6 |
| Reviews only from buyers | E18 |
| Warnings before paying someone new | A11, H12 |
| Public ledger for goals and donations | G9, G10 |

### Tier 5: coming back and spreading

| Capability | Feature ids |
| --- | --- |
| Levels, leaderboards, supporter badges | I7, I8, I13, I14 |
| Streaks with freezes and celebrations | I1 to I6 |
| Points and stamp cards for shops | I9 to I12 |
| Widgets, stream alerts, referral rewards | J5 to J8 |
| Discover, recommendations, short public posts | J9 to J11, I15 |

### Tier 6: tools, money between people, and earning

| Capability | Feature ids |
| --- | --- |
| Analytics, audience, automations, mobile app, import | K1 to K6, K13, K14 |
| Teams, yield on idle balance, staking, scheduled pay | K7 to K10 |
| Bank-format payout and an AI assistant | K11, K12 |
| Split bills, group balances, shared wallets, pots | H4 to H10, H13 to H16, G13 |
| Communities and courses | F10 to F14 |
| Funding campaigns and price predictions | G6, G7, G11 |
| How we earn | L1 to L5 |
| A pay button and developer kit for other QIE apps; streaming, batch payouts, verified invoices | M1 to M5 |

### Needs something from outside QIE

Card payments (D20, B10), file and video storage (E5, E9), contact and sign-up forms (C13), messages and push (I4, K5, G4), calendar and video calls (E11), Google and Apple sign-in (B3), social view counts and auto-replies (J14, J15). Each needs a provider chosen and recorded in a decision record before its tier starts.

### Needs QIE partner access

Selling QIE IDs for 30% (A3, L2), trust score (A9), verified identity (A12). **Verified identity is required, not optional:** three of the last five winners used QIE Pass, and it is what "know who you are paying" should rest on. QIE's partner identity API has a sandbox that teams sign up for themselves. Signing up is Prateek's step.

### Not possible on QIE today

Private amounts (part of D7 and H4), chargebacks and tax handling, open-ended predictions that settle by themselves (G12), proof of one human without revealing who.

## 7. Key journeys

Each journey is an acceptance test. It passes when a person who has never seen the product completes it on a phone, on mainnet, without help.

**The hero journey, which everything else serves**

0. **Pay a name with your face.** A person with no crypto app opens `someone.qie` from a link. They see who it is and how long the name has existed. They tap $1, confirm with Face ID, and see "Paid". The owner's balance went up in that transaction and both have a receipt that opens on the explorer. Target: under fifteen seconds once the visitor has funds; a first-time visitor is walked from zero to funded on the same screen.

**The rest**

1. **Creator: zero to a live page.** Claim a name, sign in with a passkey, add a photo and three links, pick a theme, share. Target: under two minutes.
2. **First-time payer: from nothing to paid.** Create a passkey account in one tap, add money by a transfer from an exchange or by claiming a link someone sent, then pay. A card path is wanted and not yet found.
2b. **Pay from another chain.** The pay page shows the owner's Bitcoin, Solana and Tron addresses when their name stores them, so someone with any crypto can pay without touching QIE.
3. **Wallet user: tip from a link.** Connect QIE Wallet or any wallet, pay, see their name on the wall.
4. **Buyer: buy a file.** Pay, get the file at once, find it again later from any device using the receipt.
5. **Member: join a tier.** Pay for a period, see locked posts open, see the renewal date, end it.
6. **Client: book and pay.** Pick a slot, pay into escrow, get the session, see the money release. If the session never happens, get it back without asking anyone.
7. **Friend: pay and request by name.** Type a name, see the photo, enter an amount and a note, pay. Send a request and see it paid.
8. **Send to someone who has not joined.** Send money to a link. The receiver opens it, makes a passkey, and the money is theirs.
9. **Shop: QR at the counter.** Customer scans, pays, gets a stamp. The tenth visit earns the reward.
10. **Creator: see what happened.** Every payment arrives as a notification with a thank-you action. Earnings, top supporters and best blocks are one tap away.
11. **Anyone, with no wallet at all: check the claims.** A judge path of plain links: a real paid receipt, a real refused attempt to take money, the verified contract, the live figures.

## 8. How QIE is used

Test for meaningful use: remove QIE from the journey. What real capability disappears?

| QIE piece | What it does here | What disappears without it |
| --- | --- | --- |
| P-256 check built into the chain | Verifies a passkey signature inside a contract | Paying with a face; no seed phrase |
| QIE ID names and the name registry | The page address, the pay address, "know who you are paying" | Pay by name; the owned address |
| Near-zero gas | Lets us pay gas for every user | Paying with nothing installed |
| Native QIE | The default money, obtainable on exchanges | Something a newcomer can actually get |
| QUSDC | Dollar-stable prices for those who hold it | A stable unit |
| QIEDEX | Pay a QUSDC price with QIE, for small amounts | "Pay with what you have" |
| Price feeds | Dollar display, and the bound on every swap | Honest prices; protection from a thin pool |
| QIE Wallet | Sign-in for people who already have it | The existing QIE community |
| Safe multisig | Team and group wallets | Shared control |
| QIELend and staking | A user can put idle money to work from the app | Yield on earnings |
| ISO 20022 gateway | Bank-format payout files and statements | A bridge to ordinary banking |
| QIE Pass partner API | Verified identity and trust signals, once we have access | A verified mark that means something |

## 9. How it earns

- A small, visible cut of payments, in place of a subscription.
- A paid plan that removes the cut for high earners.
- 30% of each QIE ID sold through the product, once partner access exists.
- Clearly labelled paid placement in Discover.

The exact cut is NOT DECIDED. Reference points: 0% on Ko-fi tips, 2% on QIE Yap, 5% on Luma and Buy Me a Coffee, 10% on Patreon and Gumroad.

What it costs us: gas for one million payments is about $60. The real costs are the on-ramp's fees, storage, and messages, none of which are measured yet.

## 10. Fit with what QIE's judges score

| Criterion | What we show |
| --- | --- |
| Innovation | Paying a name with a passkey, with nothing installed. No other entry uses the chain's passkey check. |
| Technical quality | A passkey account, a relayer that cannot touch funds, a checkout that holds nothing, swaps bounded by the feed; fork tests on real mainnet state, hostile cases, a mutation check. |
| User experience | The hero journey timed against Linktree, Buy Me a Coffee and Cash App on the same task. |
| Mainnet integration | The pieces in section 8, each visible on the explorer. |
| Business potential | A cut of real payments and of name sales; creators bring their own audiences. |
| Traction | Wallets, payments and repeat supporters that anyone can count on-chain. |

What the strongest entries in the field do, and we must match: one sentence, one guarantee, a real-world story, a judge path with no wallet, evidence in the repository, and written honest limits.

### What decides first place

From `research/field/WINNING.md`:

1. **Real users before judging.** No entry has any. The busiest has 268 transactions in total; the best-engineered have under 100, all their own. QIE says this round rewards launched products with measurable adoption. A few hundred real payments from distinct people would lead the field.
2. **Paying with a passkey on real phones.** The one lead no rival can close quickly.
3. **QIE Pass on the pay screen.** The piece QIE most wants used.
4. **A pay button and developer kit**, so other QIE apps can take payments through us. The last winner was praised for exactly this.
5. **The evidence standard of the best rival**, matched line for line.
6. **A real person's story**, from someone we have spoken to.

## 11. Measures of success

All read from the chain or from our own logs, never estimated.

- Pages created, and pages with at least one payment.
- Unique paying accounts, and the share that pay a second time.
- Share of payers who paid with a passkey and had no wallet before.
- Payments and their total value.
- Time from landing to a live page, and from opening a page to a completed payment.
- Share of first-time payers who finish.
- QIE IDs sold through us.

## 12. Conviction: where this stands

**What has been tried against the idea**

- 24 products studied across creator pages, payments, paid access, trust, habit and loyalty.
- The 39 other hackathon entries read, and the strongest one's contract read in full.
- Crypto products with the same base idea found and checked: most are dead.
- What won the last round and what QIE says it wants this round, read from QIE's own release; every rival's real on-chain activity counted (`research/field/WINNING.md`).
- Twelve experiments run on a fork of QIE mainnet and by live read calls, including a real browser passkey paying a real name (`experiments/README.md`).

**Why it could lose, and where each stands now**

| Weakness | Answer | State |
| --- | --- | --- |
| A visitor needs gas and a wallet to pay. | We pay the gas; a passkey makes the account. | VERIFIED on a fork: a real Chromium passkey paid a real name with a relayer paying gas. Getting the first money in is a separate row below. |
| "Link page with crypto tips" is not new and keeps dying. | The hook is paying a name with a face, not the page. | Design decision. No entry in the field does it. |
| Almost no QUSDC is in people's hands. | QIE is the default money. | VERIFIED: about 300 QUSDC held by people. |
| Thin exchange pools. | Swap only up to about $20. | VERIFIED: 0.7% at $20, 11% at $500. |
| A real passkey signs a wrapped message, not a plain hash. | Verify the WebAuthn envelope in the account contract, using a standard library. | VERIFIED on a fork with Chromium. Real phones, Safari and Firefox NOT TESTED. |
| A lost phone loses the account. | Passkeys sync through the phone maker's cloud; add a second key and a recovery path. | Design only. |
| A name may not be able to point at a contract account. | Names are ordinary transferable tokens; the account includes the receiver hook. | VERIFIED on a fork: a name moved to a contract account and payments followed. We cannot create names ourselves; they come from QIE's service or its partner programme. |
| A newcomer cannot buy QIE by card inside our flow. | Other ways in: a transfer from an exchange, a claim link someone else funds, paying on another chain to the address the name stores for it. Keep looking for a card provider. | OPEN. The largest risk left. One provider lists QIE but offers no way to pay for it. |
| A rival already offers an account with nothing installed. | Veriga makes a key in the browser. Ours is a passkey in the phone's secure hardware, for payers as well as owners. | The lead is real but narrower than first written. |
| Creators will not move for the same thing. | Lead with direct money, no processor, and supporters who need nothing installed. | A claim until real creators say so. |
| Everything is public. | Say so on the pay screen. | Accepted limit. |
| Relaying payments and taking a cut may need a licence somewhere. | Keep the user in full control: any transaction can be sent without us, and we can never hold or block funds. Get a lawyer's reading before real money. | Looked at through secondary sources only. OPEN. |
| No chargebacks. | Escrow blocks for anything delivered later. | Design only. Escrow is common in the field, so it is a feature here, not the hook. |
| 181 features is not a product. | One hook, one guarantee, one hero journey; the rest are blocks on one kernel. The last winner took first place with a broad payments platform, so breadth is an asset when it is one system. | Design only. |
| We run the relayer and the on-ramp link, so "nothing installed" depends on us. | The account works with any relayer or with the user's own gas; the contract never trusts ours. | Design only. |

**Still to be settled before the big build**

1. The passkey flow on a real phone, and on Safari and Firefox.
2. Recovery and adding a second device.
3. A way for someone with no crypto to get their first QIE inside our flow.
4. QIE Pass keys, which a rival says take time to arrive.
5. One real payment on mainnet. Needs Prateek's go and a funded key.
6. QIE Pass partner sandbox sign-up.
7. Five real creators asked whether they would move their link, and what stops them. Then a launch with real creators, because adoption before judging is what this round rewards.
8. The visual design, chosen from several directions compared side by side.

**Verdict.** Conviction is much higher than before the experiments: the two fears that could have killed the idea, gas and wallets, have working answers on QIE, and the hero journey's hardest step runs on real mainnet state. It is not yet complete. Items 3 and 7 could still change the design.

## 13. Companion documents

- `ARCHITECTURE.md`: contracts, accounts, relayer, data, storage, costs.
- `THREAT_MODEL.md`: how money or trust could be lost, and the defence for each.
- `experiments/README.md`: the evidence behind this document.
- `research/field/README.md`: the other entries and the crypto rivals.
- `research/passkey-wallets/README.md`: the wallet code we read and the decision to use the standard stack.
- `research/checkouts/README.md`: what a supporter sees at checkout on the reference products.
- Not written yet: the visual design directions, and the name of the product.
