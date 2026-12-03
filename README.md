<p align="center"><img src="docs/media/banner.png" alt="Tapname: pay anyone by name, with your face." width="100%"></p>

<h1 align="center">Tapname</h1>

<p align="center"><b>Pay anyone by name, with your face.</b><br>
One page at your <code>.qie</code> name that shows who you are and takes money.<br>
No wallet app. No seed phrase. No gas. Live on QIE mainnet.</p>

<p align="center">
<a href="https://tapname.vercel.app"><b>Open the app →</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="https://youtu.be/9oeM2WCvx7c">Watch the film</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="JUDGE.md">For judges</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="https://tapname.vercel.app/proof">Contracts and proof</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="docs/deck/tapname-deck.pdf">Slides</a>
</p>

<br>

> **The one guarantee.** Money sent to a name reaches its owner in the same transaction, and nobody, including us, can hold, freeze or redirect it.

<br>

<p align="center"><img src="docs/media/tour.gif" alt="Open a name, tap and smile, paid in seconds, check it yourself" width="420"></p>

<p align="center"><b>Try it now:</b> open <a href="https://tapname.vercel.app/momo">tapname.vercel.app/momo</a> on your phone, tap $1 and smile.<br>
New here? Press <b>Give me $1.10 to try it</b>. Your first payment needs no coins.</p>

<br>

## Why people switch

<table>
<tr>
<td width="33%" valign="top">

### 🙂 Nothing to set up
Face ID makes your account inside your first payment. No app to install, no secret words to write down, no gas to buy.

</td>
<td width="33%" valign="top">

### 💸 Nothing held
The owner is paid in the same transaction. There is no balance with us, so there is nothing to withdraw and nothing we could freeze.

</td>
<td width="33%" valign="top">

### 🔍 Nothing to take on trust
Every payment is a public receipt on the chain. The fee is 1%, fixed in a contract with no owner, no pause and no upgrade.

</td>
</tr>
</table>

## Everything you offer, on one page

Every block uses the same pay screen, the same contract and the same receipt.

<table>
<tr>
<td width="33%" valign="top"><img src="docs/media/feature-page.png" alt="Your page"><br><b>Your page</b><br>Claim a name, add blocks, pick a look, share one link or QR code.</td>
<td width="33%" valign="top"><img src="docs/media/feature-support.png" alt="Get support"><br><b>Get support</b><br>Treat jar, goals, a thank-you wall, levels, streaks and a stamp card.</td>
<td width="33%" valign="top"><img src="docs/media/feature-selling.png" alt="Sell things"><br><b>Sell things</b><br>Files, licence keys, parcels and courses, with codes, extras and splits.</td>
</tr>
<tr>
<td valign="top"><img src="docs/media/feature-clubs.png" alt="Run a club"><br><b>Run a club</b><br>Monthly seats with limits and free trials, members-only posts, a board.</td>
<td valign="top"><img src="docs/media/feature-bookings.png" alt="Bookings and questions"><br><b>Bookings and questions</b><br>Money waits in a contract until you deliver, and comes back by itself if not.</td>
<td valign="top"><img src="docs/media/feature-events.png" alt="Events and campaigns"><br><b>Events and campaigns</b><br>Tickets checked at the door. All-or-nothing funding that refunds itself.</td>
</tr>
<tr>
<td valign="top"><img src="docs/media/feature-people.png" alt="Money between people"><br><b>Money between people</b><br>Pay and request by name, money links, shared costs, pay over time, one activity list.</td>
<td valign="top"><img src="docs/media/feature-ways-to-pay.png" alt="Any way to pay"><br><b>Any way to pay</b><br>Face ID with gas on us, QIE Wallet, or dollars swapped inside the payment.</td>
<td valign="top"><img src="docs/media/feature-developers.png" alt="For developers"><br><b>For developers</b><br>Checkout by link, a public API, signed webhooks and a one-file kit.</td>
</tr>
</table>

## Built to be checked, not trusted

<p align="center"><img src="docs/media/attacks.png" alt="The proof page tries three attacks on the live checkout; each is refused" width="100%"></p>

The [proof page](https://tapname.vercel.app/proof) reads the contracts live and attacks the checkout three ways every time it loads. Each attempt is refused, with a command you can run yourself.

<table>
<tr>
<td align="center" width="25%"><h3>1%</h3>one fee, fixed forever</td>
<td align="center" width="25%"><h3>0 QIE</h3>ever held by the checkout</td>
<td align="center" width="25%"><h3>76 / 76</h3>safeguards caught when removed</td>
<td align="center" width="25%"><h3>10 / 10</h3>judge runs passed on mainnet</td>
</tr>
</table>

- **Contracts:** 125 tests on a fork of QIE mainnet, a mutation check that removes each safeguard in turn, and two independent reviews before deployment. Every risk and its test is in [`THREAT_MODEL.md`](THREAT_MODEL.md).
- **Product:** 152 browser journey runs at phone and desktop size, all passing; 3,500 controls pressed one by one on 177 screens; and every feature used by hand on mainnet, both sides of every payment checked on the chain. Details in [`TESTING.md`](TESTING.md).

## Built on QIE

| QIE piece | What it does in Tapname |
| --- | --- |
| **QIE ID** (`.qie` names) | Any existing name is payable at once. The owner is checked again inside the payment, so a name that changes hands cannot be paid by mistake. |
| **The P-256 check** | Lets a Face ID passkey own an account on the chain directly. |
| **QUSDC and QIEDEX** | Pay in dollars, or pay in QIE and have it swapped into exact dollars inside the same payment. |
| **QIE price oracle** | Every dollar figure, and the bound that keeps a swap fair. |
| **QIE Wallet** | A second way in: sign one plain sentence, then pay from your own wallet. |
| **QIE Pass** | A "verified person" mark from one yes-or-no check, ready for partner keys. |

## Live on QIE mainnet

Everything above is live at **[tapname.vercel.app](https://tapname.vercel.app)**, wired to nine source-verified contracts on chain 1990.

<details>
<summary><b>The nine contracts</b></summary>

| Contract | Address | Role |
| --- | --- | --- |
| Checkout | [`0xB61f4Bdd45853bbC91D8E1d20B3708385786275C`](https://mainnet.qie.digital/address/0xB61f4Bdd45853bbC91D8E1d20B3708385786275C) | Pays a name or an address in QIE, QUSDC, or QIE swapped to QUSDC. Pays the owner in the same transaction and keeps nothing. |
| Receipts | [`0x144057B2d1345ad99DC5AdCEdcF10d454B151347`](https://mainnet.qie.digital/address/0x144057B2d1345ad99DC5AdCEdcF10d454B151347) | The numbered record of every payment. |
| Escrow | [`0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B`](https://mainnet.qie.digital/address/0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B) | Holds a payment for later delivery. It can only go to the buyer or the seller, by clocks fixed when the buyer pays. |
| Campaigns | [`0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0`](https://mainnet.qie.digital/address/0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0) | All-or-nothing funding. Each pledge goes to the creator if the goal is reached, or back to its backer. |
| Streams | [`0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94`](https://mainnet.qie.digital/address/0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94) | Pay over time. Earned money only to the receiver, the rest only back to the sender. |
| Passkey account | [`0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D`](https://mainnet.qie.digital/address/0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D) | A smart account owned by a Face ID passkey. |
| Account factory | [`0x6a7c19256C094eADbcE2740034e7f7BC3472f340`](https://mainnet.qie.digital/address/0x6a7c19256C094eADbcE2740034e7f7BC3472f340) | Creates passkey accounts at addresses known in advance. |
| EntryPoint | [`0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f`](https://mainnet.qie.digital/address/0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f) | The standard v0.6 contract, deployed from source. |
| Gas sponsor | [`0xC03B21985AF9bDEc71324bAA118b9a57F659E906`](https://mainnet.qie.digital/address/0xC03B21985AF9bDEc71324bAA118b9a57F659E906) | Pays gas for passkey payments. It holds only our own deposit. |

No contract that touches a payment has an owner, a pause or an upgrade.

</details>

<details>
<summary><b>For judges: each criterion and where to check it</b></summary>

| Criterion | Where to look |
| --- | --- |
| Innovation | A Face ID passkey owns an on-chain account and pays a human-readable name, with gas covered. Pay [the demo page](https://tapname.vercel.app/momo); `TapWallet.sol`, `Checkout.sol` |
| Technical quality | 125 contract tests, 76 of 76 safeguards caught, two independent reviews: `TESTING.md`, `THREAT_MODEL.md`, `BUILD_LOG.md` |
| User experience | The app itself, phone-first, light and dark; every feature used by hand on mainnet |
| Mainnet integration | Nine verified contracts, the live app, and the [proof page](https://tapname.vercel.app/proof) |
| Business potential | 1% inside each payment, no balances to hold, no card network: `PRD.md` |

[`JUDGE.md`](JUDGE.md) walks the whole path without trusting us, one command at a time.

</details>

<details>
<summary><b>Run it yourself</b></summary>

Needs: [Foundry](https://getfoundry.sh), Node 22.5 or newer, pnpm.

```sh
# 1. contracts
cd contracts
script/install-deps.sh        # fetches dependencies at pinned commits
forge test                    # runs against a fork of QIE mainnet
script/mutate.sh              # breaks each safeguard in turn; a test must catch every one

# 2. a local copy of QIE mainnet with the product deployed on it (leave running)
script/dev-chain.sh

# 3. the app, in another terminal
cd ../app
pnpm install
pnpm dev                      # http://localhost:3210

# 4. tests
pnpm test                     # unit tests
pnpm test:int                 # relayer and indexer against the local chain (stop the app server first)
pnpm exec playwright install chromium
script/local-prod.sh          # in another terminal: the production build, served against the local chain
pnpm test:e2e                 # full journeys in a real browser with a virtual passkey (about 45 minutes)
cd ../sdk && node --test      # the developer kit
```

The local chain uses the well-known Anvil test keys. They hold nothing real and are refused in production, where `RELAYER_KEY`, `SPONSOR_KEY` and `SESSION_SECRET` must come from the environment (see `app/.env.example`).

</details>

<details>
<summary><b>What is in this repository</b></summary>

| Folder | What it holds |
| --- | --- |
| `contracts/` | Solidity contracts, tests on a fork of QIE mainnet, deploy scripts, mutation check |
| `app/` | The web app (Next.js): pages, pay flow, relayer, receipt indexer, tests |
| `sdk/` | The developer kit: one file to take payments from another app, with tests |
| `docs/` | Decision records, slides, screens, and notes for the QIE team |
| `JUDGE.md` | A path a judge can follow without trusting us |
| `PRD.md`, `FEATURES.md`, `ARCHITECTURE.md`, `THREAT_MODEL.md` | What is being built and why |
| `BUILD_LOG.md`, `TESTING.md` | What was done with evidence, and how to reproduce it |

</details>

## What is next

Real creators and their supporters, the QIE Wallet app, the "verified person" mark from QIE Pass, topping up by card the day a card service sells QIE, and an outside audit on top of the two reviews already done. What every person should know before they start is at [tapname.vercel.app/limits](https://tapname.vercel.app/limits).

<br>

<p align="center"><b>Every <code>.qie</code> name becomes a place to be paid.</b><br>One name, one link, one smile.</p>

<p align="center"><sub>Contracts build on <a href="https://github.com/eth-infinitism/account-abstraction">eth-infinitism/account-abstraction</a> v0.6, <a href="https://github.com/coinbase/smart-wallet">coinbase/smart-wallet</a>, <a href="https://github.com/base-org/webauthn-sol">base-org/webauthn-sol</a>, <a href="https://github.com/rdubois-crypto/FreshCryptoLib">FreshCryptoLib</a>, <a href="https://github.com/vectorized/solady">Solady</a> and <a href="https://github.com/OpenZeppelin/openzeppelin-contracts">OpenZeppelin Contracts</a>. <code>TapWallet.sol</code> adapts <code>CoinbaseSmartWallet._isValidSignature</code>. The app uses <a href="https://viem.sh">viem</a> and <a href="https://nextjs.org">Next.js</a>. MIT licence.</sub></p>
