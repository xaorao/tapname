# Architecture

How the product in `PRD.md` is put together. This is the design before the build: every part marked VERIFIED has evidence in `experiments/README.md`; everything else is a decision to be proven when that part is built.

## 1. The shape

```
            Browser (one responsive web app)
   page builder · public page · checkout · receipts · dashboard
                 │                         │
        passkey (Face ID)            wallet (QIE Wallet, any EIP-1193)
                 │                         │
                 ▼                         │
        Relayer (pays gas only)            │
                 │                         │
                 ▼                         ▼
   ┌───────────────────── QIE mainnet (chain 1990) ─────────────────────┐
   │  Account factory → Passkey account (one per passkey user)          │
   │  Checkout  ── pays owner in the same transaction, holds nothing    │
   │  Receipts  ── the record every other part reads                    │
   │  Escrow    ── holds money only for blocks delivered later          │
   │  Campaigns ── holds pledges until a campaign ends: all or nothing  │
   │  Streams   ── pays someone over time; the sender can stop it       │
   │  Passes    ── memberships and tickets, bought through Checkout     │
   │  QIE pieces: name registry (Zone), P-256 check, QIEDEX router,     │
   │              price feeds, QUSDC                                    │
   └────────────────────────────────────────────────────────────────────┘
                 ▲
                 │ reads events
        Indexer + API  →  database (pages, blocks, profiles, feeds, stats)
                 │
        Storage for files and images · messages · card on-ramp (outside QIE)
```

One rule shapes all of it: **the chain holds everything that is about money or proof; our servers hold only what makes it fast and pretty.** If our servers vanish, every payment, receipt and balance is still there and still the user's.

## 2. On-chain parts

All contracts: Solidity 0.8.28, compiled for **Shanghai** (QIE rejects newer opcodes), no owner, no pause, no upgrade, no function that moves anyone's funds except as that part's rules say.

### 2.1 Checkout

BUILT (`contracts/src/Checkout.sol`), tested on a fork with hostile cases and a mutation check.

- `payNative(Pay)`: pays in QIE. `payQusdc(Pay, amount)`: pays in QUSDC. `paySwap(Pay, amount)`: buys exactly that much QUSDC with the payer's QIE on QIEDEX, pays, returns the change.
- `Pay` carries the name (or empty, to pay an address), the payee the app showed, the block reference, a note hash and an optional affiliate.
- With a name, it resolves the name through the Zone registry at payment time and reverts if the owner is not the payee the app showed. A name transfer can never silently redirect a payment.
- Sends the owner their money and our cut in the same transaction and ends holding exactly what it held before; it checks this itself.
- Swaps are refused above 20 QUSDC, when the pool asks more than 8% above the price feed, or when the feed is older than 7 days (the feed is updated when the price moves, not on a clock; it has gone more than 12 hours without an update 141 times and more than 7 days once). The payer's own limit is the value they send.
- `setTerms(ref, affiliateBps, shares)`: a payee can share their own incoming payments for one reference with up to five co-payees and an affiliate, all paid in the same transaction. Nobody can set terms for someone else.
- The fee (1%) and its receiver are fixed at deployment. No owner, no pause, no upgrade, no withdrawal.

### 2.2 Receipts

BUILT (`contracts/src/Receipts.sol`).

- A numbered record per payment: who wrote it (`source`), payer, payee, token, amount, fee, time, and the reference it paid for. Stored, so other contracts can check "did this account pay for this?".
- Any contract may write a receipt, and each receipt names its writer. The product trusts only its own contracts as sources. This lets escrow and passes write receipts later without redeploying anything, with no owner and no allow-list to manage.
- A note is not stored on-chain. Its salted hash is emitted with the receipt, signed by the payer as part of the payment, and the text is kept by our server.
- A receipt is a record, not a token.
- The public receipt page reads the chain directly. The wall, totals and dashboard read an indexed copy that can be rebuilt from the chain.

### 2.3 Passkey account

VERIFIED with a real Chromium passkey on a mainnet fork (`experiments/fork/src/WebAuthnAccountSpike.sol`), using the Solady library's WebAuthn verification on top of the chain's P-256 contract.

- One small contract per passkey user, holding the public key of their passkey.
- `execute(to, value, data, deadline, assertion)`: checks the passkey's WebAuthn assertion, whose challenge is the account's own hash of the call, then makes the call. Anyone may submit it, so the relayer can.
- The account stores the hash of our web address and refuses a passkey made for any other site. Face, fingerprint or PIN is required, not only presence.
- A counter stops replays. A deadline stops old requests. The signed message includes the chain id and the account's own address.
- Created through a factory at a predictable address, so a person's address is known before the account exists and money can be sent to it first.

**Decision after reading the strongest open wallets (`research/passkey-wallets/README.md`): use the standard stack.** The account-abstraction EntryPoint (version 0.6), the Coinbase wallet and its factory, our relayer as the submitter, and a paymaster so the user pays no gas. It is audited, already has many owners, message signing and token receiving, and it ran against QIE state on the fork. Our own small account stays as a fallback. The wallet can be upgraded only by its own owner; the checkout cannot be upgraded by anyone.

NOT BUILT, and needed before this is real:

1. **Real devices.** The flow is proven with Chromium's virtual authenticator. iPhone, Android, Safari and Firefox are not tested.
2. **More than one key.** Add a second device; remove a lost one.
3. **Recovery.** Passkeys sync through the phone maker's cloud, which covers a lost phone for most people. Beyond that: a recovery key the user saves, or trusted contacts. To be designed and attacked in the threat model.
4. **Batching.** Approve and pay in one confirmation.

A passkey account cannot stake through the chain's staking contract, because that contract acts on the signer of the transaction, which is the relayer. VERIFIED from the chain's source.

### 2.4 Escrow

BUILT (`contracts/src/Escrow.sol`), tested on a fork with hostile cases, fuzzing and a mutation check. Used by bookings and paid questions.

- For things delivered after payment: bookings, paid messages, requests.
- Three clocks, fixed when the buyer pays: a cancel time (the buyer may cancel before it), a release time (from it until the expiry anyone may trigger the payout, which can only pay the seller, and our server does; the two must be at least three days apart; absent for deals only the buyer can release), and an expiry (anyone may refund the buyer from it).
- The buyer can release at any time. The seller can refund at any time.
- Money only ever goes to the buyer or the seller. No owner, no pause, no upgrade, no arbiter.
- A refund cannot be blocked; a refused refund waits to be collected.
- The fee is taken only when the seller is paid, and a receipt is written then, with the escrow as its source.

There is no dispute step: the clocks decide. Users are told this before paying.

### 2.4a Campaigns

BUILT (`contracts/src/Campaigns.sol`), tested on a fork with hostile cases, a random-pressure test and a mutation check. Used by the campaign block. Decision record: `docs/decisions/01-campaigns.md`.

- A creator sets a goal in QIE and an end time, at most 90 days away. Both are fixed.
- Backers pledge until the end. A pledge cannot be withdrawn early.
- After the end: if the total reached the goal, anyone may send each pledge to the creator, which writes that backer's receipt; if not, or if the creator cancelled, anyone may send each pledge back to its backer.
- Money leaves one pledge at a time. No call loops over the list of backers.
- No owner, no pause, no upgrade. Our server makes the after-the-end calls automatically and has no special role in the contract.

### 2.4b Streams

BUILT (`contracts/src/Streams.sol`), tested on a fork with hostile cases, a random-pressure test and a mutation check. Used by "Pay over time". Decision record: `docs/decisions/02-streams.md`.

- The sender pays the whole amount in. It is earned evenly, second by second, between a start and an end at most 366 days apart.
- Anyone may call `claim`, which pays the receiver what is earned and not yet paid, and writes a receipt from the sender to the receiver.
- Only the sender may stop it, before the end: the receiver is paid what was earned, the rest returns whole.
- No owner, no pause, no upgrade. QIE's own vesting module was not used because it does not exist on a fork and so could not be tested.

### 2.5 Memberships

BUILT without a contract of their own. A member is whoever the checkout's receipts show paid this owner for a seat, at least a month's price, within the time those payments cover; it is worked out from the chain each time. Nothing is ever pulled from an account. Tickets are still to build.

### 2.6 QIE pieces we call

| Piece | Address | Use | Evidence |
| --- | --- | --- | --- |
| Zone name registry | `0x9aab56e7727af53A3131985BFB16d845319b7bdc` | `domainExistsByName(label, "qie")`, `domainOwnerByName(label, "qie")`. Lower-case label only. | VERIFIED on mainnet and fork |
| P-256 check | `0x0000000000000000000000000000000000000100` | Passkey signatures. Input: hash, r, s, x, y. | VERIFIED on mainnet and testnet |
| QIEDEX router | `0x08cd2e72e156D8563B4351eb4065C262A9f553Ef` | `getAmountsIn`, `swapETHForExactTokens` | VERIFIED on fork |
| QIE price feed | `0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17` | Dollar display; bound on swaps. 8 decimals. Has been seen almost three hours old. | VERIFIED |
| QUSDC | `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5` | 6 decimals. Mint and burn only by its vault. | VERIFIED |
| QUSDC vault | `0xdc20F1FEe9e03184ddABcce96f01e3C570e43D45` | Wrapped USDC in, QUSDC out, 1 to 1 | VERIFIED from source |

Not available at their usual addresses, so we do not rely on them: Multicall3, Permit2, the CREATE2 deployer, the ERC-4337 EntryPoint.

## 3. The relayer

Pays gas so a passkey user needs no QIE for fees. VERIFIED in principle on the fork; a rival entry runs the same pattern on mainnet.

- Accepts a signed request, checks it, submits it, and pays the gas.
- **Allow-list.** It pays only for calls to our own contracts and only for named functions. Anything else is refused.
- **Limits.** Per account and per device, per hour and per day. A ceiling on gas per call.
- **It can never move a user's money.** It only delivers a message the user signed. If it is offline, a user can send the same call themselves or through any other relayer.
- **Its key holds a small float** of QIE, topped up from a separate wallet. Losing the relayer key loses only that float.
- Cost: about $0.00005 a payment. Abuse costs an attacker more effort than it costs us money, but the limits still stand.

## 4. Off-chain parts

| Part | Holds | If it is lost |
| --- | --- | --- |
| Web app | Nothing | Redeploy |
| API and database | Pages, blocks, looks, profiles, messages, posts, follow lists, cached stats | Pages must be rebuilt; no money or receipt is affected |
| Indexer | A copy of our contracts' events, for fast lists and totals | Rebuilt from the chain |
| File storage | Images, product files, videos | Files must be restored from backup |
| Messages | Email, push | Notifications stop; nothing else |
| On-ramp link | Nothing of ours | Users fund by transfer instead |

- QIE has no indexer for third-party contracts, so we run our own and read events from the RPC, with failover across the listed endpoints.
- Paid files, links and texts are served only to the owner and to an account whose receipt, read from the chain, shows it paid this owner for this product at the price. Files sit on the server's disk behind one module so the storage can be swapped.
- A page's content lives in our database. Publishing a hash of it on-chain, so a page can be proven unchanged, is an option to decide later.
- Providers for storage, messages and video are NOT CHOSEN. Each gets a decision record before it is used.

## 5. Identity

- **Passkey users**: an account contract. Their page lives at our address under a handle until a `.qie` name points at their account.
- **Wallet users**: their own address, which may already own a `.qie` name.
- **Names**: ordinary transferable tokens in the Zone registry, created only by QIE's own service. A contract account can own one (VERIFIED on a fork); it must include the standard token receiver hook. A user gets a name from QIE's app, or through us once we have partner access, and moves or links it to their account.
- **"Know who you are paying"**: the pay screen shows the name, whether it is a paid or free name, how old it is, and how many receipts it has received. All read from the chain.
- **Verified identity and trust score** come from QIE's partner API when we have access. Until then the product makes no such claim.

## 6. Getting money in

A first-time payer needs QIE in their new account. Three ways, all on the pay screen:

1. **Card**: NOT AVAILABLE as far as checked. Guardarian lists QIE but offers no way to pay for it; QIE Wallet uses Alchemy Pay, not confirmed for QIE. A provider is still to be found.
2. **Transfer** from an exchange or another wallet, to the account's address or QR code.
3. **Claim link**: someone sends money to a link; the receiver opens it, makes a passkey, and it is theirs. This is also how "pay someone who has not joined" works, and how a judge gets a small starting balance.
4. **Another chain**: a paid name can store Bitcoin, Solana and Tron addresses. The pay page shows them, so a payer with any crypto can pay the owner directly. Those payments are outside our checkout and have no receipt on QIE.

## 7. Cost

| Item | Figure | Evidence |
| --- | --- | --- |
| Gas for a payment we relay | about $0.00005 | Fork gas at the live gas price |
| Gas for one million payments | about $60 | Same |
| Creating a passkey account | NOT MEASURED on its own. A whole test that deploys one account used 380,081 gas, so it is well under a hundredth of a cent | Fork |
| Swap inside checkout | 0.3% to the pool plus price impact: 0.7% at $20, 2.5% at $100 | Live quotes |
| On-ramp fee | No working card path found | |
| Storage, messages, servers | NOT ESTIMATED | |

Gas will never decide whether this is affordable. The on-ramp's fee and minimum decide whether a $1 tip from a newcomer makes sense, and that is not known yet.

## 8. Testing

- **A fork of QIE mainnet is the test bed.** Testnet lacks the name registry, QUSDC and the exchange.
- Passkey tests run with the local engine set to newer rules, because only then does it have the P-256 check at the same address. The contracts themselves are compiled for Shanghai.
- Every money path gets hostile cases and a mutation check before it is called done (`BUILD_GUIDE.md` section 2.3).
- End-to-end tests drive a real browser with a virtual passkey device.
- Mainnet transactions happen only with Prateek's go.

## 9. Build order

1. Deploy the standard stack on the fork from source: EntryPoint, wallet, factory, paymaster. Then passkeys on real phones and browsers.
2. Add-a-device and recovery screens on top of the wallet's many-owner model.
3. Relayer with allow-list and limits.
4. Checkout and receipts, hardened from the experiment.
5. Name step: resolve, show, link.
6. The pay screen and the hero journey, end to end on the fork.
7. Page model, builder and public page.
8. Indexer and API.
9. Funding: transfer, claim link, card.
10. First mainnet deployment and one real payment.
11. Then the tiers in `PRD.md` section 6, in order.

## 10. Open decisions

Decided since this was first written, with reasons in `BUILD_LOG.md`: receipts are records, not tokens; the fee is fixed in the contract; recovery is a second passkey or a backup wallet added by the owner; the app is Next.js with SQLite behind a small data layer.

| Decision | Options | Needed before |
| --- | --- | --- |
| Hosting | To be chosen with a decision record | First public deployment |
| Storage, messages, video | Providers to be compared | Their tiers |
| Page content on-chain | Hash only, or nothing | Page model |
| Disputes | None, a time lock, or an arbiter | Escrow |
