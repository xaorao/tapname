<p align="center"><img src="docs/media/banner.png" alt="Tapname: pay anyone by name, with your face." width="100%"></p>

<h1 align="center">Tapname</h1>

<p align="center"><b>Pay anyone by name, with your face.</b><br>No wallet app, no seed phrase, no gas. Live on QIE mainnet.</p>

<p align="center">
<a href="https://tapname.vercel.app"><b>Open the app</b></a> ·
<a href="https://youtu.be/xEG3-Xf6NwI"><b>Watch the 3-minute film</b></a> ·
<a href="docs/deck/tapname-deck.pdf"><b>Slides</b></a> ·
<a href="JUDGE.md"><b>For judges</b></a> ·
<a href="https://tapname.vercel.app/proof"><b>Contracts and proof</b></a> ·
<a href="https://tapname.vercel.app/limits"><b>Honest limits</b></a>
</p>

> **The one guarantee:** money sent to a name reaches its owner in the same transaction, and nobody, including us, can hold, freeze or redirect it.

## One smile to pay

![Open a page, tap an amount, smile, paid](docs/media/pay.png)

1. Open **https://tapname.vercel.app/momo** on your phone. It is our own demo page.
2. Tap **$1**, then **Smile to pay**. Your phone makes a passkey; that is your account.
3. Your new account is empty, so press **"Give me $1.10 to try it"**: a small fund we set aside sends you enough for one payment. Then pay.
4. The receipt links to the transaction on the QIE explorer. `JUDGE.md` shows how to read it from the chain yourself.

## Do not trust us. Check.

![A real mainnet payment on the QIE explorer, with the fixed fee, the empty checkout and the verified contracts](docs/media/proof.png)

Every payment is a public receipt. The fee is 1%, fixed in the contract. The checkout holds nothing between payments. All nine contracts are source-verified on the explorer, and none that touches a payment has an owner, a pause or an upgrade.

## How it works

![Your face unlocks a passkey; the passkey owns the account; the checkout pays the owner in the same transaction](docs/media/how.png)

- **A passkey is the account.** The device's Face ID key is the owner of an account on the chain, checked by QIE's own P-256 check. No extension, no seed phrase, and no service holding a key.
- **Any `.qie` name is payable today.** The name is looked up on the chain, so it has a pay page whether or not its owner ever joined.
- **We pay the gas** for passkey payments: a fraction of a cent each. A relayer delivers what you approved and can change nothing.

## Everything a person offers, on one page

Every block uses the same pay screen, the same contract and the same receipt.

### 1. Your page

Claim a name, add blocks for what you offer (15 kinds), pick a look, share a link or QR code.

**Why you can trust it:** A page can only sit at a `.qie` name its account owns on the chain.

![Your page](docs/media/feature-page.png)

### 2. Get support

A treat jar, goals, a thank-you wall, supporter levels and streaks, a stamp card.

**Why you can trust it:** Every wall entry, level and stamp comes from a payment receipt on the chain.

![Get support](docs/media/feature-support.png)

### 3. Sell things

Files, links, licence keys, parcels, courses with lessons, discount codes, order extras, splits and affiliates.

**Why you can trust it:** What you bought opens from your own receipt, checked for buyer, seller, item and price.

![Sell things](docs/media/feature-selling.png)

### 4. Run a club

Monthly seats with limits and trials, posts for members or supporters, a board.

**Why you can trust it:** Membership is read from what was paid on the chain. Nothing renews by itself.

![Run a club](docs/media/feature-clubs.png)

### 5. Bookings and questions

Paid sessions, paid questions with a deadline, commissions in steps, session packs.

**Why you can trust it:** Money waits in a contract with no owner: paid out on delivery, refunded by itself if not.

![Bookings and questions](docs/media/feature-bookings.png)

### 6. Events and campaigns

Free and paid tickets checked at the door; all-or-nothing funding with rewards.

**Why you can trust it:** A pledge can only go to the creator if the goal was reached, or back to its backer.

![Events and campaigns](docs/media/feature-events.png)

### 7. Money between people

Pay or request by name, money links for people not here yet, shared costs, batch payouts, pay over time.

**Why you can trust it:** A money link's key lives only in the link; we never hold the money.

![Money between people](docs/media/feature-people.png)

### 8. Any way to pay

Face ID with gas on us, QIE Wallet, dollars (QUSDC) swapped inside the payment, trial money for newcomers.

**Why you can trust it:** One checkout and one receipt for every way to pay.

![Any way to pay](docs/media/feature-ways-to-pay.png)

### 9. For developers

Hosted checkout by link, a public API, signed webhooks, a one-file kit, page statistics.

**Why you can trust it:** Your app confirms a payment from the chain's receipt, not from our word.

![For developers](docs/media/feature-developers.png)

## We attack it ourselves

![The proof page tries three attacks on the live checkout; each is refused](docs/media/attacks.png)

The [proof page](https://tapname.vercel.app/proof) tries three attacks on the live checkout every time it loads, and shows each one refused with a command anyone can rerun. Behind it: 125 contract tests on a fork of mainnet, 76 of 76 safeguards caught when removed, and two independent reviews before deployment.

## What is real today

| Part | State |
| --- | --- |
| Nine contracts on QIE mainnet, source verified on the explorer | LIVE |
| Passkey account, created and paying in one sponsored transaction | LIVE on mainnet. Tested with Chromium's test passkey; a phone's real Face ID has not been tested by us yet |
| Paying a real `.qie` name, with the owner checked inside the payment | LIVE; the refusal for a swapped owner is checked live on the [proof page](https://tapname.vercel.app/proof) |
| Pages, tips, selling, clubs, bookings, events, campaigns, streams, groups | BUILT; every journey passes on a local copy of mainnet, and the held-payment journeys on QIE testnet. Only plain payments have been made on mainnet so far |
| QIE Wallet sign-in and payments | Sign-in WORKS with the real QIE Wallet extension (on testnet). Payments are tested with a stand-in wallet; with the real extension the payment reached the wallet, which would not send it on testnet because of a QIE explorer gap |
| Paying in QUSDC, or in QIE swapped to QUSDC through QIEDEX | LIVE: one of each made on mainnet through the contract (receipts 7 and 8). In the app, anyone holding QUSDC can pay with it, and a page can ask to be paid in dollars, so QIE is swapped into exact QUSDC inside the payment (up to $20). Tested on a local copy of mainnet with the real exchange |
| "Verified person" mark from QIE Pass | BUILT, switched off: it needs partner keys we do not hold |
| Real users | NONE yet. Every mainnet payment so far is one of our own tests |

## Contracts on QIE mainnet (chain 1990)

| Contract | Address |
| --- | --- |
| Checkout | [`0xB61f4Bdd45853bbC91D8E1d20B3708385786275C`](https://mainnet.qie.digital/address/0xB61f4Bdd45853bbC91D8E1d20B3708385786275C) |
| Receipts | [`0x144057B2d1345ad99DC5AdCEdcF10d454B151347`](https://mainnet.qie.digital/address/0x144057B2d1345ad99DC5AdCEdcF10d454B151347) |
| Escrow | [`0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B`](https://mainnet.qie.digital/address/0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B) |
| Campaigns | [`0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0`](https://mainnet.qie.digital/address/0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0) |
| Streams | [`0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94`](https://mainnet.qie.digital/address/0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94) |
| Passkey account | [`0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D`](https://mainnet.qie.digital/address/0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D) |
| Account factory | [`0x6a7c19256C094eADbcE2740034e7f7BC3472f340`](https://mainnet.qie.digital/address/0x6a7c19256C094eADbcE2740034e7f7BC3472f340) |
| EntryPoint | [`0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f`](https://mainnet.qie.digital/address/0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f) |
| Gas sponsor | [`0xC03B21985AF9bDEc71324bAA118b9a57F659E906`](https://mainnet.qie.digital/address/0xC03B21985AF9bDEc71324bAA118b9a57F659E906) |

No contract that touches a payment has an owner, a pause or an upgrade. The fee is 1%, fixed when the checkout was made.

### What each one does

| Contract | Role |
| --- | --- |
| `Checkout.sol` | Pays a `.qie` name or an address in QIE, QUSDC, or QIE swapped to QUSDC. Pays the owner in the same transaction, writes a receipt, keeps nothing. No owner, no pause, no upgrade; the fee is fixed at deployment. |
| `Receipts.sol` | The numbered record of every payment. Each receipt names the contract that wrote it. |
| `Escrow.sol` | Holds a payment for something delivered later. The money can only go to the buyer or the seller, decided by three clocks fixed when the buyer pays. No arbiter, no owner. |
| `Campaigns.sol` | All-or-nothing funding. Pledges are held until the end time, then each goes to the creator if the goal was reached or back to its backer if not. No owner. |
| `Streams.sol` | Pay someone over time. Earned money can only go to the receiver; unearned money only back to the sender. No owner. |
| `account/TapWallet.sol` | The passkey account: the Coinbase Smart Wallet with the EntryPoint set at deployment and user verification required. |
| EntryPoint v0.6, wallet factory, verifying paymaster | Unmodified standard contracts, deployed from source. |


## How it uses QIE

| QIE piece | How |
| --- | --- |
| QIE ID (`.qie` names) | Any existing name is payable at once. The checkout takes the owner the payer was shown and stops the payment if the name has moved. A page can only sit at a name its account owns. |
| The P-256 check at `0x100` | Lets a passkey own an account directly. |
| QIE Wallet | A second way in, found the way QIE's guide says. |
| QIE price oracle | Every dollar figure, and the bound on swaps. |
| QUSDC and QIEDEX | Pay in QUSDC, or pay in QIE and have it swapped inside the same payment. |
| QIE Pass | A yes-or-no "verified person" mark, built and waiting for keys. |

## Evidence, by what judges score

| Criterion | Where to look |
| --- | --- |
| Innovation | A passkey that owns an on-chain account pays a human-readable name, with gas paid for it: `contracts/src/account/TapWallet.sol`, `contracts/src/Checkout.sol`, and receipt 2 on mainnet |
| Technical quality | 125 contract tests on a fork of mainnet; 76 of 76 safeguards caught when removed (`contracts/script/mutate.sh`); two independent reviews before deployment, with what they found and what was fixed, in `BUILD_LOG.md`; each risk and its test in `THREAT_MODEL.md` |
| User experience | The app itself, phone-first; 38 browser journeys at two sizes plus a screen-by-screen audit, in `TESTING.md` |
| Mainnet integration | Nine verified contracts, the live app, and the [proof page](https://tapname.vercel.app/proof), which tries three attacks against the live checkout on every load |
| Business potential | A 1% fee taken inside each payment, with no balances to hold and no card network. `PRD.md` and `FEATURES.md` |

## What is in this repository

| Folder | What it holds |
| --- | --- |
| `contracts/` | Solidity contracts, tests on a fork of QIE mainnet, deploy scripts, mutation check |
| `app/` | The web app (Next.js): pages, pay flow, relayer, receipt indexer, tests |
| `sdk/` | The developer kit: one file to take payments from another app, with tests |
| `docs/` | Decision records, screens, and notes for the QIE team |
| `JUDGE.md` | A path a judge can follow without trusting us |
| `PRD.md`, `FEATURES.md`, `ARCHITECTURE.md`, `THREAT_MODEL.md` | What is being built and why |
| `BUILD_LOG.md`, `TESTING.md` | What was done with evidence, and how to reproduce it |

## Run it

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
pnpm test                     # unit tests: relayer rules, splitting, levels, lessons, streams, address guard
pnpm test:int                 # relayer and indexer against the local chain (stop the app server first)
pnpm exec playwright install chromium
script/local-prod.sh          # in another terminal: the production build, served against the local chain
pnpm test:e2e                 # full journeys in a real browser with a virtual passkey (about 17 minutes)
cd ../sdk && node --test      # the developer kit
```

The local chain uses the well-known Anvil test keys. They hold nothing real and are refused in production, where `RELAYER_KEY`, `SPONSOR_KEY` and `SESSION_SECRET` must come from the environment (see `app/.env.example`).

## Honest limits

- Losing every passkey with no spare key or backup wallet loses the account. Nobody can reset it.
- No card payments: no card service sells QIE. Money comes in from an exchange, a wallet or a friend.
- Payments are public. Notes are kept off-chain; only a salted hash of a note is on-chain.
- Dollar figures are estimates; the QIE amount a payer approves is exact.
- The contracts have not had an outside audit. They had one independent review before mainnet, which found a flaw that was fixed (see `BUILD_LOG.md`).
- The gas sponsor contract has an owner (us), who can withdraw our own gas deposit and nothing else. No contract that touches a user's payment has an owner.
- Swap payments rely on a QIE/USDT price feed run by QIE and treat QUSDC as one dollar. A swap is capped at 20 QUSDC.
- Held money (escrow, campaigns, streams) follows clocks and totals fixed at the start. There is no referee and no way for us to reverse an outcome.
- A funded campaign does not guarantee delivery, and a creator could self-pledge from another account.
- Seat limits, buyer limits and event capacity are counted by the server, not the chain.
- No emails or notifications, and nothing renews by itself.
- Passkeys were tested with Chromium's virtual authenticator. Physical iPhone and Android devices, Safari and Firefox are not yet tested.
- QIE Wallet sign-in was tested with a stand-in wallet that answers as QIE's guide describes, on the local copy and on testnet. The real extension and phone app are not yet driven.
- The "Verified person" mark (QIE Pass) is built and off: it needs partner keys, and its request shape has not been run against QIE's service.
- The contracts are on QIE mainnet (addresses in `contracts/deployments/mainnet.json` and `JUDGE.md`). The app is live at https://tapname.vercel.app, served from one machine of ours (up only while it is awake). Every mainnet payment so far is one of our own tests; the live count is on the front page.

## Built with

Contracts build on [eth-infinitism/account-abstraction](https://github.com/eth-infinitism/account-abstraction) v0.6, [coinbase/smart-wallet](https://github.com/coinbase/smart-wallet), [base-org/webauthn-sol](https://github.com/base-org/webauthn-sol), [FreshCryptoLib](https://github.com/rdubois-crypto/FreshCryptoLib), [Solady](https://github.com/vectorized/solady) and [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts). `TapWallet.sol` adapts `CoinbaseSmartWallet._isValidSignature`. The app uses [viem](https://viem.sh) and [Next.js](https://nextjs.org).
