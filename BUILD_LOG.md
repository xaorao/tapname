# Build log

The running record of what was done, with evidence. Newest entry first. Each entry follows the template in `BUILD_GUIDE.md` section 6.

---

## Human QA of every feature on mainnet

Every level of the human QA plan (P0 to P12) run on the live site the way people use it: each person in their own
browser, passkeys and the real QIE Wallet extension, every wallet window read before approving, both sides of every
payment checked on the chain. Record and evidence: `TESTING.md` (Human QA on QIE mainnet). Plan: written before the run.

- **Found and fixed, then rechecked live:**
  - Double booking of one time, and the last club seat, event place or limited product sold twice. The gas sponsor
    now holds the last place for the first person who starts paying (`app/src/server/slotholds.ts`).
  - Money sent by address showed nowhere in the app. Built Activity (`docs/decisions/07-activity.md`): every
    transaction the product touches is traced with the node's call tracer; each person's rows add up to their balance.
  - Share previews pointed at the build machine; connection addresses were kept in plain text; a full seat looked open
    while loading; a money link gave its receiver slightly less; wallet receipts named the wrong payer of the network
    fee; the page header counted only checkout payments; an empty relayer or sponsor deposit gave no plain answer; a
    `.qie` name changing owner mid-payment gave a vague failure; downloads failed for file names in other scripts; a
    pay link to a held-money block quietly took a tip; an unstarted campaign showed publicly; a request could not be
    declined; pay over time needed $1; the home page named people who had left Discover; and wording on many screens.
- **New journeys:** activity, twenty payments at once, an empty relayer and sponsor deposit, a name changing owner,
  two people booking one time or taking the last seat, time zones, the longest text at 320px, share previews.
- **Gas really spent by the whole run:** under 0.2 QIE (relayer and sponsor deposit); the rest of the working money
  moved between our own accounts and was returned.

## Paying in dollars, and one account per person

Both asked for by Prateek. Plans in `docs/decisions/04-qusdc-in-the-app.md` and `05-one-account-per-person.md`, written first.

- **Dollars (QUSDC) in the app.** No contract change: the checkout, the relayer's rules and the receipts already handled QUSDC.
  - A payer who holds enough QUSDC sees "Pay with: QIE / Dollars (QUSDC)". One passkey approval covers the approval of the token and the payment; a wallet confirms twice. The network fee is ours.
  - A page can turn on "Get paid in dollars". Payers who pay with QIE then have it swapped into exactly the price in QUSDC inside the payment, on QIE's exchange, with the cost shown first (about 1% today); unspent QIE comes back. Over $20, or when the exchange is more than 8% from the feed, the screen says so and the payment goes in QIE.
  - Plain payments only: tips, products, courses, session packs, money requests, clubs and tickets. Bookings, paid questions, commissions and campaigns stay in QIE because their contracts hold QIE.
  - Tested on a local copy of mainnet with the real exchange (`e2e/qusdc.spec.ts`): a dollar page paid $3 by a QIE holder receives exactly 2.97 QUSDC; a QUSDC holder pays $1 in one approval and spends no QIE; $25 to a dollar page goes in QIE with the reason; someone without QUSDC is not offered it.
- **One account per person.** A browser that has had an account here now signs in when a signed-out action is pressed, instead of making a second account. If no passkey answers, the message says so, and the same button pressed again makes a new account; the pay screen also offers "Make a new account instead". Claiming a name while signed out signs in first and goes to the existing page. A passkey is renamed after the page when the browser supports it. Tested in `e2e/one-account.spec.ts`.
- **Also fixed:** the keys screen showed its messages far below the buttons, out of view; they are now next to the buttons and scrolled into view. The creator journey now checks that a spare passkey on the same device is refused and one on a second device (a security key) is added.

## The real QIE Wallet extension, and passkeys on real devices (checked from the code)

Asked for by Prateek.

- **Real QIE Wallet extension (4.2.5, the listing QIE's own site links to, `oljchdcgmibnjbbopolafbjncfhdacjb`), on testnet with a throwaway wallet holding only test QIE.** VERIFIED in a real browser:
  - It announces itself as `me.qiewallet` and sets `window.qie`, and says it is MetaMask, as QIE's guide says.
  - Connect: the wallet shows our site, the account and what the site may do; approved.
  - Network: with test networks hidden it refuses to switch (error 4902) and our app shows the right advice; once they are switched on it reports chain 1983.
  - **Sign-in works end to end:** the wallet shows our readable sentence (site, address, "This costs nothing and moves no money", chain 1983, one-time code, two-minute expiry), signs it, our server checks it, and the account and its page come back.
  - Claiming a page with the wallet account works.
  - **Payment reached the wallet correctly** (0.0002 test QIE to our testnet checkout, labelled "Test network mode") **but could not be sent:** the wallet shows a balance of 0 and disables Confirm, because QIE's testnet explorer has not indexed this address, although every RPC node reports 0.05 test QIE. A QIE-side gap, written up in `docs/NOTES_FOR_QIE.md`. Tried: refreshing the wallet, waiting two minutes, a plain self-send. Not tried: mainnet, which would need a wallet holding real money.
- **Passkeys on real devices**, from an independent review of the code against the WebAuthn spec, Apple, Google, WebKit and Chromium sources (no real device was used):
  - Fine, with evidence: high-s signatures are normalised (190 of 400 real P-256 signatures were high-s; all verified after); clientDataJSON as Safari and Chrome produce it; Face ID, Touch ID and Android flags; synced passkeys and sign-in from another device; the site name `tapname.vercel.app`.
  - Fixed: passkeys are now made for one fixed site name on the public build, and refused elsewhere with "open the page at …" (the tunnel address used to make passkeys that could never be used again); a passkey whose registration did not arrive is kept and used on the next try instead of leaving a dead passkey on the device; a spare passkey is refused by the keychain that already holds the account's passkey, so it really is a backup; separate, accurate messages for a closed prompt, an unsupported device (some Windows PCs cannot make P-256 keys), a duplicate and a wrong site; a warning inside Instagram-style in-app browsers, where Apple and Android do not let passkeys work; registration refused from other sites. Tested in `e2e/passkey-edges.spec.ts`.
  - Not changed, written down: on iOS before 17.4 Safari needed the passkey prompt to follow the tap closely, and our pay flow does network work first; Apple removed that rule in iOS 17.4. A desktop signed in with an iPhone's passkey scans a QR code for each payment, as Apple's design requires. Two signed-out actions can make a second account instead of signing in.

## Always-on hosting, trial money, QUSDC and swap payments on mainnet, public repository

All four asked for by Prateek.

- **Always on:** a macOS login service (`~/Library/LaunchAgents/com.tapname.public.plist`) runs `app/script/serve-forever.sh`, which starts the public site and checks it every half minute on addresses that are never cached; two failed checks in a row restart the app, the tunnel and the public address. Tested: with the app and tunnel killed, the site came back by itself; with the service itself killed, macOS restarted it. `caffeinate` keeps the machine awake while it serves. After a reboot the site starts when the user logs in; automatic login is not set on this Mac.
- **Trial money for newcomers and judges:** the add-money screen offers "Give me $1.10 to try it" from a separate float wallet (`MAINNET_FLOAT_*` in `.secrets/mainnet.env`, 18 QIE put in). One grant per account and per connection a day, 25 in all, never to an account that already holds enough, and the count shown is what the float can really cover. Decided instead of a funded money link in the public repository, which key-scanning bots would empty. Tested locally at both sizes (`e2e/trial.spec.ts`: grant, payment, second grant refused, signed-out refused) and once on the live site (receipt 9). What the demo page receives is moved back into the float.
- **QUSDC and QIEDEX on mainnet:** a payment of 1 QUSDC swapped from QIE inside the checkout (receipt 7, `0x1a7dc3f0…c1e4`) and a payment in QUSDC (receipt 8, `0xbb8ed409…710b`). Fee 1% in each; the checkout held nothing after. Found: the node's gas estimate for a QIEDEX swap is too low and the first purchase reverted; added to `docs/NOTES_FOR_QIE.md`.
- **Public repository:** https://github.com/xaorao/tapname. Before publishing, every file was checked: none of our private keys or secrets, no tokens, emails or personal paths; the long hex strings left are signature fixtures and the well-known public test keys. `CLAUDE.md` and the copy of QIE's docs are kept out. Commits use GitHub's private no-reply address. A fresh clone passes all 125 contract tests as the README says.

## Final checks after the polish, and one mistake

- **Mistake, found by the live test and reverted:** I had made the relayer ask the node for a gas limit to save the minimum charge. That is wrong for ERC-4337: `handleOps` succeeds even when the payment inside it runs out of gas, so the estimate is too low. On mainnet the payment inside reverted (`0xa3298455…e201`); nobody's money went anywhere it should not, but the test's new passkey account kept the 6.05 QIE (about $1) it had been given, and its key existed only in the test browser, so that QIE cannot be recovered. The proven limit is back. The saving was about 0.002 QIE a payment, not worth the risk. `docs/NOTES_FOR_QIE.md` corrected.
- **Live site, after the fix, both sizes:** two real passkey payments (receipts 5 and 6, fee exactly 1% read from the chain, checkout balance 0 after), and the public-screen check (twelve screens clean, live strip matching the chain, the proof page's three attacks refused with their reasons, the demo page present). 4 of 4.
- **Local copy:** 39 of 39 journeys at phone size; screen audit in light and dark at both sizes clean after one fix (the new command boxes on the proof page failed the dark-mode contrast check); 134 unit tests; 49 chain tests.
- **Not covered:** desktop-size local journeys after the last two changes (they passed, 39 of 39, before them); testnet after the polish (no contract change since the last testnet run).
- To avoid losing test money again, a smoke test that funds a new passkey account should give it a recoverable backup owner first. Not built yet.

## Audit and polish: three independent reviews, then fixes

Asked for by Prateek: audit everything a judge or user sees, check the competition and the hackathon's own requirements, and make it the best version.

- **Three reviews, each by a separate reviewer not shown our conclusions:** a judge-style audit of the live site (every public screen, phone and desktop, light and dark, plus README and JUDGE.md); the eight strongest rival entries' sites and READMEs, with a fresh read of the submissions list (59 now; one new real entry, Muster); and the hackathon site's own rules, form and criteria. What they found is in `research/field/README.md`.
- **Changed on the front page:** the example in the hero is our real demo page (`momo`) with its real payments, and a link to pay it; a live strip read from the chain (network, receipts, QIE held by the checkout, latest receipt), which says plainly that every payment so far is our own test; a "pay any name" box; a sentence explaining a `.qie` name against a page name; a QIE Wallet answer; "working name" removed.
- **Changed on the proof page:** three attacks on the live checkout are tried on every load (swap the receiver of a name payment, park money in the checkout, ask for an owner), each shown refused with the contract's reason and a `cast` command that was run against mainnet as written; a cost table; the gas sponsor is said to have an owner.
- **Other fixes from the audit:** the developers page shows the real site address instead of a placeholder; a newcomer is no longer told "Welcome back"; reading pages have footer links; a `.qie` name that is taken points its owner to QIE Wallet; the wide-screen final button no longer wraps; the test account that appeared in Discover is now a labelled demo page and the audit account is unlisted; "Ready in 30 seconds" (never measured) removed.
- **Documents:** README rewritten (live link, the guarantee, what is real today, mainnet addresses, how QIE is used, evidence by judging criterion, screens from the live site); JUDGE.md rewritten around mainnet with paths by time and commands run as written; `docs/NOTES_FOR_QIE.md`; `LICENSE` (MIT, matching the contracts' own tags; Prateek may change it).
- **Found while measuring costs:** QIE charges at least half of a transaction's gas limit. The relayer now asks the node what a payment needs instead of sending a fixed generous limit.
- **Not fixed, needs Prateek:** hosting that does not depend on this Mac; a funded money link for judges and real QUSDC and swap payments on mainnet (each spends real QIE); a real phone's Face ID; the real QIE Wallet app; QIE Pass keys; public repository, video, presentation; real users.
- **Not done from the audit, by choice:** dark mode on the landing page's coloured bands (they keep their pastel colours with dark text, which passes the contrast check); the Japanese labels above sections stay as decoration, marked with their language.
- **Not covered:** the reviewers did not test with a real phone, Safari or Firefox; rival demo videos were not watched.

## The app is public: https://tapname.vercel.app

Prateek asked for it to be hosted from this Mac behind a Vercel address.

- `app/script/public.sh` builds the app against the mainnet contracts into its own folder (`.next-public`, data in `data/mainnet`), serves it on port 3300, opens a Cloudflare quick tunnel to it, and redeploys the one-file Vercel project in `hosting/proxy` so that `tapname.vercel.app` forwards to the tunnel. The public address is fixed: passkeys and wallet sign-ins are tied to it (`RP_ID`, `ORIGINS`).
- Tested on the live address, both sizes: a newcomer's passkey payment of $1 with gas paid by the relayer (receipts 3 and 4, read back from the chain), wallet sign-in, and twelve public screens opened with a clean console, no sideways overflow and the receipt API agreeing with the chain. Screens looked at: home, pay, paid, receipt, proof.
- Found by looking at the live receipt: a fee of 0.0593 QIE was written "0.05", so the lines did not add up. Amounts under one QIE now show three meaningful figures.
- Limits: the site is up only while this Mac is awake and the script is running; the tunnel address changes on each start and the script redeploys the proxy. The full journey suite was not run on the live site because every journey spends real QIE; it runs on the local copy and on testnet.

## Deployed to QIE mainnet

Prateek said to deploy, and chose the deploy wallet `0xD87BE887d2C788C32A8C1427Bb4fAc48C8d001f8` as the fee wallet (he was told it is fixed forever and that its key file must be backed up).

- Deployed with `script/Deploy.s.sol` at block 12255372. Addresses: `contracts/deployments/mainnet.json`. Cost about 0.02 QIE in gas, plus a 10 QIE deposit for sponsoring users' gas and 5 QIE to the relayer.
- Checked on the chain, on a second node: each of the nine contracts' code equals our build (immutables masked); every address the checkout was given; fee 100 bps on all four; swap cap 20 QUSDC; price bound 800 bps; feed age 7 days; escrow claim window 3 days; the account trusts our EntryPoint; the factory points at our account code; the sponsor's signer.
- Source verified on the explorer for all nine (the explorer's API reports `is_verified: true` for each).
- Receipt 1, `0xfc29841b…ef8a`: 0.1 QIE through `payNative`; the payee got 0.099, the fee wallet 0.001, the checkout held 0 afterwards.
- A payment to `anish.qie` was simulated, not sent: accepted with the real owner, refused with `PayeeChanged` for a wrong one. `swapQuote` answers although the feed was about a day old, which the old 12-hour limit would have refused.
- Receipt 2, `0xe77fc81f…1fba`: through the app served against mainnet (`app/script/mainnet-prod.sh`, `e2e/mainnet-smoke.spec.ts`): a newcomer's passkey account was created and paid a page 5.93 QIE in one sponsored operation; the payer paid exactly the amount and the relayer the gas. This is the first proof on the real chain of the P-256 check, the EntryPoint, the gas sponsor and the relayer together. The payee was a throwaway wallet of ours and the money was sent back.
- The app picks the real contracts with `NEXT_PUBLIC_DEPLOYMENT=mainnet`; without it, it uses the local copy as before.
- Not covered: a phone's real passkey; the real QIE Wallet app; escrow, campaigns and streams on mainnet (covered on the local copy and on testnet with the same code); a public address for the app.
- Keys: `.secrets/mainnet.env` holds the deploy/fee wallet, the relayer, the sponsor signer and a throwaway test wallet. It is not committed. Prateek must keep a backup of it.

## Second review of the fixes, and three more changes before mainnet

- A second independent reviewer attacked the new send code and the escrow changes. Result: no way to lose money or force a debt; the gas arithmetic holds (a paid receiver always sees at least 100,000 gas, checked by sweeping gas amounts). It raised points that were then fixed:
  - Escrow `claim` is open to anyone from the release time and can only pay the seller, so a seller who is away is still paid. `keepDeals` on the server does it, and also refunds expired deals. Chain test: `src/server/deals.int.test.ts`.
  - A deal with a release time needs at least 3 days between it and the expiry.
  - `withdrawTo(address)` on Escrow, Campaigns and Streams.
  - Deploy script refuses built-in addresses as the fee wallet.
  - New test that a paid receiver was given its full gas allowance, on the tightest path (a refund).
- Evidence: 125 contract tests; 76 of 76 mutants; 134 unit and 49 chain tests; 38 journeys at each size and 4 timed runs on the local copy, all on the final contracts.
- Testnet, redeployed with the final contracts: hero, escrow, commission, session packs, campaign, stream and three wallet journeys at phone size, 9 of 9. The other journeys and desktop size were not re-run on testnet after the final changes.
- Prateek's decisions: no separate fee-box contract; the fee goes straight to his wallet. He was told what is fixed forever: 1% fee, the fee wallet, held payments in QIE only.
- Feature check: every built feature is served by these contracts; later features are added as new contracts that write to the same receipt book, not by changing these.

## Review before mainnet: one real flaw and four smaller ones fixed in the contracts

Asked for by Prateek: nothing on mainnet can be changed later, so check everything first.

- **Method.** I read all five contracts and the account in full; an independent reviewer (a separate agent, not shown my conclusions) did the same and wrote proof tests; every outside contract the checkout depends on was read on live mainnet; the feed's whole history was read; the mainnet deploy was dry-run as the real deployer.
- **Found and fixed.**
  - HIGH: a stream's receiver could make `stop()` fail at any gas by returning a huge answer when paid, so the sender could never take back the unearned part. Proven with a test, which the old code fails. Fix: `src/Send.sol`, used by Escrow, Campaigns and Streams: bounded gas, the answer never copied, and a refusal if the caller gives too little gas.
  - The swap path's 12-hour feed limit would have had it switched off right now (the feed was 20 hours old). The feed moves on price, not on a clock. Limit set to 7 days from its measured history.
  - Escrow: a seller's claim is now refused from the expiry on, and a release time already passed is refused at opening.
  - Deploy script: refuses any chain but 1990, a zero sponsor signer, and a fee wallet that is zero or a contract.
  - `Receipts.hasPaid` now says in its notes what it does not prove.
- **Evidence.** 121 contract tests on a fork of mainnet; 73 of 73 mutants caught (five new). A valid P-256 signature returns 1 and a wrong one returns empty on three live mainnet nodes. A live mainnet node ran the creation of our largest contract and returned its 15,850 bytes. Dry run of `Deploy.s.sol` against live mainnet: succeeds, about 17.8 million gas, about 0.036 QIE at 2 gwei.
- **App.** Server gas for settle, refund and claim raised (a send now needs 150,000 gas in hand). The seller's "Collect" button and wording follow the new claim window.
- **Reviewer's notes accepted, not changed:** payments under 100 wei pay no fee; a payer can pay themselves; a campaign creator can self-pledge from another address; a payee can change affiliate terms just before a payment; the gas sponsor contract has an owner (us) who can withdraw our own deposit and nothing else.
- **After the fixes.** Local copy: 38 journeys at phone size, 38 at desktop size, 4 timed runs, 48 chain tests: all pass. Testnet, redeployed with the fixed contracts: hero, escrow, commission, session packs, campaign, stream and the three wallet journeys at phone size, 9 of 9. Not re-run on testnet after the fixes: the other journeys, and desktop size.
- **Not covered.** The Coinbase wallet, EntryPoint and WebAuthn library line by line (unmodified upstream code). QIEDEX's router internals and whether QUSDC can block transfers. No outside paid audit.

## QIE Wallet sign-in, QIE Pass, JUDGE.md

- **QIE Wallet (item 25).** A second way in beside the passkey. The wallet's own address is the account; it pays from itself and pays its own gas. No contract change.
  - Found as QIE's guide says (EIP-6963 `me.qiewallet`, `window.qie`); chain ids compared as numbers; a disconnect read as an empty account list.
  - Sign-in is one "Sign in with Ethereum" message naming our site, the chain, a one-time code and a two-minute life (`src/server/walletlogin.ts`).
  - Payments go through the same `sendCalls`; a wallet confirms one call at a time. A stop part-way keeps and shows what was already paid. Batch payouts mark each line as it lands.
  - A wallet that owns `.qie` names is offered them (QIE's public service suggests, the chain confirms each).
  - The pay screen no longer tells a wallet payer that gas is "free, on us".
- **Evidence.** 13 chain tests on sign-in (replay, another wallet, swapped address, another site, another network, expired, over-long life, unknown code, not a sign-in message) and owned names. Three browser journeys at both sizes on the local copy, and the same three plus the hero journey on QIE testnet with real transactions: 8 of 8.
- **QIE Pass (item 26).** `src/server/qiepass.ts`: one silent yes-or-no call, cached an hour; anything but QIE's literal "true" shows nothing; a failure is "could not check", never "not verified". Off without keys. 10 tests against a stand-in service, and a browser journey showing the mark on the page and pay screen.
  - New defence: a display name or handle cannot imitate a trust mark ("verified", "real name", "official", a tick). 18 tests.
  - The request shape is OBSERVED in two rivals' code (they agree), not verified by us.
- **JUDGE.md (item 27).** Every command in it was run against the testnet contracts.
- **Regression.** Every older journey at both sizes (33 and 34), 16 audit and other-browser checks, 134 unit tests, 48 chain tests: all pass.
- **Not covered.** The real QIE Wallet extension and phone app. QIE's real Pass service. Wallet journeys for escrow, campaigns, streams, clubs and batch payouts (they share the same send path, but only pay-by-name was driven with a wallet). Full testnet suite not re-run, only wallet and hero.

## Research and plan: QIE Wallet, QIE Pass, the field again

- Asked for by Prateek.
- QIE Wallet: read the live integration guide (`docs.qie.digital/qie-wallet-integration-guide-for-websites`) and our notes. No key or registration needed. Plan written.
- QIE Pass: its docs are behind the partner sign-up. The request shape and signing were read in Alibi's public code and are labelled OBSERVED, not verified by us. Plan written; switching on needs keys.
- The field, read again from the hackathon home page: 57 records (39 before), 9 new real projects. Still no personal page or pay-by-name. **BotFolio signs users in with a passkey and pays gas**, through Privy, for play money; read in its repository. Our old line "nobody uses passkeys" was corrected in `research/field/README.md` and the judgement record. BotFolio has a `JUDGE.md` and a real Android test.
- Plan: `docs/decisions/03-qie-wallet-and-qie-pass.md`. New items 25 to 27 in `PRIORITIES.md`.
- Not covered: the nine new rivals' sites and videos were not opened, only their descriptions, and BotFolio's code for the passkey question.

## Re-check after the testnet fixes; the disk; two timing faults found and fixed

- The disk filled to zero during the re-check. Cause: the local test chain kept every old state on disk under `~/.foundry/anvil/tmp`, 29 GB over a day. Deleted with the chain stopped (logged in `~/disk-cleanup-log.md`). `contracts/script/dev-chain.sh` now starts it with `--prune-history 5000`: recent states in memory, none on disk. After a full run: 0 bytes there.
- Two timing faults, found because a few journeys failed now and then (events, licence keys, gifts, private notes), never twice in a row:
  - **A request for the latest payments could get an older read.** If a read of the chain was already running, a page that needed everything up to now was handed that older read. Now such a request waits for one more read after it.
  - **The indexer's "newest block" answer was cached for a second**, so a receipt opened the instant a payment landed could miss it. The indexer now asks without the cache.
  - Evidence: the four journeys that failed now and then passed 24 of 24 times (three repeats each, both sizes).
- Full run on the local copy after all fixes: 33 at phone size, 33 at desktop size, 4 timed runs, 16 audit and other-browser checks (one skipped by design), 106 unit tests, 35 chain tests: all passed.
- Not covered: the two timing fixes came after the testnet run; testnet was not run again.

## QIE testnet: deployed, and every journey run on the real network

- Asked for by Prateek: test on testnet so that we know everything works on a real network.
- Done:
  - Four throwaway keys made on the command line, kept in `.secrets/testnet.env` (never committed). The faucet gave 2 test QIE to the deployer on the first try; there was no captcha.
  - Testnet has no `.qie` name registry, QUSDC, exchange or price feed, so `contracts/src/testnet/StandIns.sol` provides stand-ins with the same functions; they refuse to deploy on any chain but testnet. `script/DeployTestnet.s.sol` deploys them, then the product contracts through the same `DeployLib` as mainnet. Addresses: `contracts/deployments/testnet.json`. The stand-in price is $5,000 a test QIE, so 2 test QIE cover several full test runs.
  - The app builds against testnet with `NEXT_PUBLIC_NETWORK=testnet` (`app/script/testnet-prod.sh`). Every page shows a "test money only" bar, and the proof page says which parts are stand-ins.
  - The browser tests run against testnet with `E2E_NETWORK=testnet`, paying from the faucet-funded wallet with amounts scaled to the test price.
- Found on the real network and fixed in the product (each also matters on mainnet):
  - **Amounts were rounded to 0.01 QIE whatever QIE is worth.** At a higher price a $3 payment would be off by a dollar. The rounding step now follows the price, and small amounts show enough decimals. Unit-tested at prices from $0.001 to $250,000.
  - **A money link counted anything under 0.01 QIE as empty.** At a higher price a $2 link could never be collected. "Empty" now means "no more than the fee a collect would leave", measured in gas.
  - **QIE nodes can refuse requests.** The testnet nodes answer about 10 at once and refuse the rest (29 of 40 in a test); mainnet took 40. The app now batches its chain reads and retries refused ones.
  - **Testnet receipts lack `effectiveGasPrice`**, which mainnet's have. The relayer crashed after a payment had gone through. It now falls back to the price it offered.
  - **The group page kept showing a paid debt** when it loaded before our index had read the block. It now looks again by itself while a debt is open.
  - **The public receipt API said "no such receipt" for a receipt our index had not read yet.** It now checks the chain's receipt count and answers 503 "try again" in that case, and 404 only when the receipt really does not exist.
- Evidence:
  - First passkey payment on testnet: a new account paid `anish.qie` in the stand-in registry, the payer spent nothing on gas, the owner received the amount less 1%.
  - Every untimed journey at phone size: 33 passed (after the fixes above; the run before them had 4 failures, then 1). At desktop size: 32 passed, then the one failure was fixed and passed. Timed campaign and stream journeys at phone size: both passed, including the automatic payout and refund.
  - Test QIE used: about 1.6 of 2. About 0.4 left.
  - Harness, not product: the tests' own funding helper needed retries and a fixed gas limit on testnet, because the node's gas estimate for a stand-in registry call came back too low.
- Not covered:
  - Item 5 is unchanged. These runs use Chromium's test passkey; no phone, no real Safari.
  - The four stand-ins are ours, not QIE's real registry, QUSDC, exchange or feed; those were tested only on the mainnet copy.
  - The timed journeys were not run at desktop size on testnet.
  - Browser errors from the testnet nodes refusing requests are filtered out on testnet runs, because they come from QIE's nodes, not from the product.

## Item 5: real Safari, tried again

- `safaridriver` no longer reports the automation setting as off. It now times out while "finding or launching a compatible local Safari". Tried twice, the second time with a 90-second wait. Safari itself was not running.
- Reading: Safari cannot be opened from this session's command line, likely because it needs a logged-in desktop to start into. NOT VERIFIED.
- Item 5 stays BLOCKED. A payment by hand on a real phone is still the surest way to close it.

## Full run after the second polish round

- One sitting, fresh fork, production build with every polish change in it: 33 journeys at phone size, 33 at desktop size, 4 timed runs: 70 passed. `pnpm test` 100, `pnpm test:int` 35. Audits, keyboard journey and other-engine checks passed in the round before, on the same code except the landing page's main landmark.
- Open, unchanged, and Prateek's: item 5 (a passkey payment on a real phone or in real Safari) and the mainnet deploy. He answered "not now" to both.

## Polish pass, second round: filled states, narrow width, speed

- Closed the gaps listed as not covered in the first round.
- Built: an audit of screens once people have used them. A fan follows, tips with a note, backs a goal, joins the club, books a session, asks a question and writes on the board; then 21 screens of the owner and the fan are checked and photographed. Thirteen screens are also loaded at 320px wide, the narrowest width the accessibility rules require.
- Found and fixed:
  - Statistics could say "300% of views": payments made from links that never show the page outnumbered page views. The rate is now given only when it is a real share.
  - The feed showed an event's date as "2026-12-08". Now "Tue, Dec 8" with the city.
  - The money screen's grid left a hole when it had an odd number of items.
  - The landing page had no main landmark for screen readers.
  - The payment toast now leaves after 8 seconds, not 12.
- Evidence:
  - Filled-state and 320px audit: passed at phone and desktop size. All 21 phone pictures read by eye.
  - Lighthouse, phone profile, production build: landing 98 performance, 98 accessibility (100 expected after the landmark fix, not re-measured), 100 best practices; name page 99, 100, 100; pay screen 98, 100, 100; Discover 98, 100, 100. Largest paint 1.7 to 1.8 s, layout shift 0 to 0.008, blocking time 30 to 60 ms.
  - After the fixes: both audits, the keyboard journey, the tools and spreading journeys, the visual sweep, the hero journey and the other-engine checks all passed.
- Not covered: Lighthouse ran against this machine, not a real network or a hosted server. No screen reader was listened to. No load test.

## Polish and QA pass, asked for by Prateek

- Part: the whole product. Method: `QA_MASTER_GUIDE.md` sections 5.20 to 5.26 (rendering, visual, copy, errors, accessibility).
- Built: `e2e/audit.spec.ts`. One page is filled with all 15 kinds of block, then 63 screens are opened as a visitor and as the owner, plus each block's editor, in light and dark, at phone and desktop size. Each screen is checked for sideways scroll, text off screen, raw values (undefined, NaN), a quiet console, serious accessibility faults (axe, WCAG A and AA) and tap targets on phones. A keyboard-only journey of the pay screen was added.
- Found and fixed:
  - **With the chain unreachable, name and pay pages showed a raw "Application error"**, and a receipt showed "404". Found by accident when the local chain was killed by the system. There are now designed error and not-found screens that say it is on our side and that no money moved; a receipt tells "no such receipt" from "could not reach the chain".
  - The reorder arrows in the builder were 26px tall, too small for a thumb. Now 34 by 40.
  - Dark mode: text-style buttons on pastel cards were too faint to read. They now take the colour of what they sit on.
  - Locked lessons were dimmed until their text failed contrast. They are now marked with a dashed outline.
  - The decorative phone on the landing page could be reached with Tab. It is now inert.
  - The money screen had ten small buttons crowded on the balance card. Two stay; the rest are a tidy grid with a short hint each.
  - Page cards showed raw dates ("2026-12-08"). Now "Dec 8", with the city for events.
  - An empty wall was a tall blank card. The members screen told an owner who has a club to add one. The payments tile on statistics wrapped mid-number. An owner looking at their own unstarted campaign got no pointer to start it. A button label wrapped onto two lines. All fixed.
  - A person given a product now sees it in their library; the giver no longer does.
- Read by eye: 49 phone screens in light mode, the dark versions of the busiest screens, seven block editors, and four desktop screens. Capture artefact, not a defect: the tab bar appears mid-page in full-page pictures of the builder.
- Evidence, one sitting, fresh fork, production build:
  - Audit: 4 runs passed (63 screens each) plus the keyboard journey.
  - Browser journeys: 33 at phone size, 33 at desktop size, 4 timed, 9 in Safari's engine and Firefox: all passed.
  - `pnpm test` 100, `pnpm test:int` 35, contracts unchanged (111 tests, 68 of 68 mutants), lint and types clean.
  - First load of the landing page: 222 kB of script.
- Not covered:
  - Screens that need real activity to fill (a paid deal, a full stamp card, a funded campaign) were audited empty here; their filled states are seen only in the journey screenshots.
  - No screen reader was listened to; the accessibility check is automated.
  - No Lighthouse run, no load test, no 200% zoom check.
  - A payment toast can sit over a screen's title for a few seconds.
  - Item 5 (real passkey on a phone or real Safari) and the mainnet deploy are unchanged: both wait on Prateek.

## Prateek's answer on the two held steps

- Asked: switch on Safari's "Allow remote automation" so the passkey journeys can run in real Safari; and deploy to QIE mainnet with a funded key.
- Answer to both: not now.
- So: item 5 stays BLOCKED and nothing is sent to mainnet. Both are ready to run the moment he says so. Nothing else on the list is open.

## Item 5: a fourth method tried, and where the list stands

- Tried: driving the real Safari 26.6 on this Mac through `safaridriver`, which supports a passkey test device. Result: the session is refused with "You must enable 'Allow remote automation' in the Developer section of Safari Settings". That is a system setting; changing it is Prateek's call, so it was left alone. Real Firefox is not installed on this Mac, and no driver for it is present.
- State: item 5 is BLOCKED on outside things, with four methods written down in `PRIORITIES.md`. It is not counted as passed.
- The product is not done by its own definition until two things happen that the project rules reserve for Prateek: a payment by hand on real phones, and the mainnet deploy. Everything up to both steps is built and tested on a fork of mainnet.

## Full regression after the leftovers

- Evidence, one sitting, fresh fork of QIE mainnet, production build:
  - `forge test` 111 passed; `script/mutate.sh` 68 of 68 (contracts unchanged since that run).
  - `pnpm test` 100 passed; `pnpm test:int` 35 passed; `node --test` in `sdk/` 6 passed. Lint and type-check clean.
  - Browser, Chromium with a virtual passkey: 33 untimed journeys at phone size, 33 at desktop size, 4 timed runs (campaigns and streams, both sizes): 70 passed.
  - Browser, Safari's engine (iPhone 15 and desktop) and Firefox: 9 passed.
- State of the list: items 1 to 4 and 6 to 24 PASS. Item 5 CONDITIONAL PASS: three methods tried and written in `PRIORITIES.md`; only a person holding a phone can close it.
- What only Prateek can do, each built up to that step:
  - Mainnet: the deploy script and every contract are ready; a funded key and his yes are needed. Until then "works end to end" is proven on a fork of mainnet, not on mainnet.
  - A real phone: open the app on an iPhone and an Android phone and make one payment with Face ID or a fingerprint.
  - An outside audit, a messaging provider, QIE Pass sandbox access, the final name, pushing the repository.

## The leftovers, built (24f)

- Part: priority 24f. Nothing on the list is "not built" any more: each line is built, covered by something built, decided against with its reason, or waiting on a messaging provider.
- Built or decided:
  - Session packages: a booking block sells N sessions for one price. Sessions come from receipts and count down as times are booked. A time given back before the cancel window returns the session. A time taken with a package is closed to everyone else.
  - Commissions in steps (milestone release): two to four steps, each paid up front into its own escrow deal in one approval, each released by the buyer when that step is delivered, each refundable on its own.
  - Events by city, with a listing page.
  - An automatic thank-you on every new payment.
  - Pasting a list of links into the builder.
  - A public membership check for bots.
  - Gifts: a bought product or course can be given once.
  - A year recap page with a share picture.
  - Decisions:
    - **Milestones use the existing escrow, one deal per step, with no referee.** The buyer decides when a step is done; anything not released returns. No new contract.
    - **A package is paid to the seller up front, not held**, and the page says so. Holding it would need a new contract for a small gain.
    - **A gift moves the receipt's access; it does not copy it.** One purchase, one holder. It cannot be undone, and only the giver is told who it went to.
    - **Weekly leagues and friend streaks were decided against**: they turn spending into a contest.
    - **Shared editing of a page and family accounts were decided against**: they need roles inside the account contract.
- Evidence:
  - `pnpm test`: 100 passed. New: 5 for which reward a pledge earns, 5 for reading pasted links.
  - Browser journeys at phone size on the production build, each passed: session packages (offer, no free booking without a package, buy, 2 of 2 then 0 of 2, a third booking refused, the times closed to others, give one back, a stranger cannot cancel or book); commission (two held deals from one approval, nothing reaches the seller on delivery, releasing step 1 pays exactly that step less 1%, declining step 2 returns every wei, escrow ends where it started); the four smaller features (two links from four pasted lines with the script line dropped, the thank-you under a new payment together with the payer's own note, the event found under Kyoto and not Osaka with its online link never on the page, the member check false for a tipper and a stranger, true with seat and end date after joining); gifts (a tip cannot be given, nobody but the payer can give, not to oneself, not twice, the receiver opens it and the giver no longer can on the page or through the API, a stranger is not told who received it, buying again restores it, the same for a course); recap (named giving only, share picture returns a PNG).
- Bugs found and fixed:
  - The automatic thank-you created the note before the payer's own words were attached, so their note was lost. The order is fixed; the test asserts both appear.
  - The recap share picture crashed the image renderer on lines with mixed text. Fixed; the picture was looked at.
- Not covered: these journeys at desktop size until the full regression below. A package's sessions follow the block's current size, so changing it changes what old buyers hold. Gifts do not appear in the receiver's library list; they open from the product or course page.

## Reward tiers, and the other browser engines

- Part: 24f (G7) and item 5.
- Built or decided:
  - Campaign rewards: up to four, each an amount, a title and an optional limit. A pledge earns the dearest reward it reaches, compared in QIE at the rate fixed when the campaign started. A full reward cannot be picked. The backer sees their reward; only the creator sees who gets what.
  - Browser tests now also run in Safari's engine (iPhone 15 and desktop sizes) and in Firefox, for every screen that needs no passkey.
- Evidence:
  - `pnpm test`: 5 new tests for which reward a pledge earns (95 in all).
  - Campaign journey with rewards, phone size, real clock: passed. A limited reward shows "1 of 1 left", then "all gone"; its pledge address leads back to the campaign; each backer sees their own reward; the creator's list names both rewards and another backer's view names neither.
  - Other engines: 9 passed (3 per engine). Eleven public screens load with status 200, do not scroll sideways, use the product's fonts and log nothing; the pay screen reads the price and the name from the chain; the passkey API is present in all three.
- Bug found and fixed: in Firefox every page logged a content-policy error. The validation library tested whether it may evaluate text as code, and the policy refused. The library is now told not to test. Chromium never showed it.
- Item 5 stays a CONDITIONAL PASS. Approving with a passkey cannot be driven in WebKit or Firefox by the test tools, and no physical phone is available. The three methods tried are written in `PRIORITIES.md`.
- Not covered: the full campaign journey at desktop size after the reward change (run with the next full regression).

## Final regression of the whole list

- Part: every item, 1 to 24.
- Evidence, all from one sitting on a fresh fork of QIE mainnet and the production build:
  - `forge test`: 111 passed. `script/mutate.sh`: 68 of 68 caught (run after the last contract change).
  - `pnpm test`: 90 passed. `pnpm test:int`: 35 passed. `node --test` in `sdk/`: 6 passed.
  - `pnpm test:e2e`: 62 passed, in three commands: 29 at phone size, 29 at desktop size, and the 4 timed runs of campaigns and streams.
  - Lint and type-check: clean.
- State of the list: items 1 to 4 and 6 to 24 PASS (many "as scoped", with what was left out named in `PRIORITIES.md`); item 5 CONDITIONAL PASS, waiting on physical phones.
- Not covered, for the whole product:
  - Nothing is on QIE mainnet. Everything ran on a local fork.
  - No physical iPhone or Android phone, no Safari, no Firefox.
  - No outside audit of the five product contracts.
  - No card top-up, no messaging provider, no QIE Pass identity: each needs something from outside.
  - No load test, and no real users yet.
- Prateek must, when he chooses: supply a funded key and say yes to the mainnet deploy (five product contracts plus the account stack); sign up for the QIE Pass sandbox; decide the final name; push the repository.

## The last leftovers, and the closing sweep (24f)

- Part: priority 24f, and a sweep of the public pages.
- Built or decided:
  - The receipt tells a payer when that payment took them up a level, and shows people the payee publicly supports.
  - Every other leftover feature has one line in `PRIORITIES.md` saying built, covered, decided against, not built or outside, with the reason.
  - The landing page has a section on what a page can hold, with links to the developer guide and Discover.
  - The limits page has five new entries: held money has rules and no referee; a funded campaign is not a delivered promise; some limits are kept by our server; nothing renews by itself; uploaded words and files are stored readable.
  - The visual sweep now covers 31 screens (it covered 14).
- Evidence:
  - Levels journey, extended, both sizes: "You are now a Friend" after $3 and "a Good friend" after $7 more; nothing after a payment that crosses no level; a payer of the fan is shown the person the fan supports by name and not the one she supported unnamed.
  - Visual sweep: 4 passed (light and dark at phone and desktop): no sideways scroll, no text off screen, clean console, on all 31 screens. The dark pictures of the new screens were read: Discover, the developer guide, statistics, pay over time, buttons and alerts, developers, groups, batch payouts.
- Gate: PASS as scoped.
- Not covered: listed per feature in `PRIORITIES.md`.
- Prateek must: see "Held for Prateek" in `PRIORITIES.md`.

## Pay over time (24e)

- Part: priority 24e. Decision record written first: `docs/decisions/02-streams.md`.
- Built or decided:
  - `Streams.sol`: the sender pays the whole amount in; it is earned evenly by the second; the receiver, or anyone for them, can take what is earned at any time; the sender can stop it and get the unearned part back whole. No owner, no pause, no upgrade.
  - "Pay over time" from the send screen: who, how much, how long (minutes, hours or days), one approval. Both sides see their streams with the earned amount growing, and the one action open to them.
  - A keeper pays out finished streams by itself.
  - Decisions:
    - **Our own contract, not QIE's vesting module.** The module does not exist on a fork, so nothing about it could have been tested.
    - **The whole amount is paid in at the start**, so a stream can never run dry.
    - **Each payout is a normal receipt from the sender to the receiver.**
    - **The start time is left to the chain**, so nothing depends on the clock of the sender's device.
- Evidence:
  - `forge test`: 111 passed. 21 new: even earning that caps at the total; a claim pays the receiver whoever presses; claiming twice in one second pays once; pieces add up to the whole and no more; a stop pays the earned part and returns the rest whole; only the sender stops, and only once, and never after the end; nothing is earned after a stop; a stop before the start returns everything; streams cannot be drained through each other; a receiver and a sender that refuse money block nobody; re-entry from either side is refused; a random-pressure test (256 runs) where every wei reaches one of the two people.
  - `script/mutate.sh`: 68 of 68 caught, 19 new for streams.
  - `pnpm test`: 90 passed; 3 new for the relayer's stream rules, 5 for the earning rule used on screen.
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build and a fresh fork: 62 passed in three commands (58 untimed, then the 4 timed runs; one timed run failed on a test bound and passed after the bound was corrected, see below). New journey on the real clock: a $5 one-minute stream and a $10 one-hour stream are opened; the receiver takes part of the first, which lands in her balance and in her ledger; the sender stops the second, the receiver has exactly what was earned less 1% and no way to take more, and the rest is back with the sender; the first stream finishes and the remainder arrives without anyone pressing anything.
- Test corrected, product unchanged: the test allowed the receiver 2 wei above 99% of the total; with three payouts she had 3, because the fee is rounded down on each payout in her favour. The bound is now "never less, at most a few wei more".
- Gate: PASS.
- Not covered: no outside audit. Two safeguards (the re-entry guards on claim and stop) have no mutant: with the paid figure raised before money moves, removing them changes nothing a test can see. A stream's receiver cannot be changed and a stream cannot be topped up.
- Open: 24f.
- Prateek must: nothing new. The mainnet deploy he holds now has six product contracts: receipts, checkout, escrow, campaigns, streams, plus the account stack.

## Courses, a board, and small moved items (24b, 24c, 24d)

- Part: priority 24b, 24c, 24d.
- Built or decided:
  - Course block: a price and lessons in order. A lesson can be a free preview, or open some days after the reader bought. The course page lists every lesson with what is open and why not; each lesson has a tick box and a way to the next; progress is shown.
  - Board block: messages and one level of replies, for everyone, for supporters at a level, or for club members at a seat. The owner pins and can remove anything; a writer can remove their own.
  - Groups: split by shares (like 2 to 1), and leaving a group when even.
  - A file of every payment the signed-in account made or received.
  - Decisions:
    - **A course is unlocked by its receipt, and the days of a later lesson count from that receipt's time on the chain**, so access cannot be granted or back-dated by anything but a payment.
    - **A closed lesson's or board's words are never sent**: not in the page, not in the API. Only the reason it is closed.
    - **A board reuses the same audience rule as posts.** No second permission system.
    - **Nobody leaves a group while they owe or are owed.**
- Evidence:
  - `pnpm test`: 82 passed. New: 7 for when a lesson opens (to the second, per buyer, free preview, owner) and how the wait is worded; 4 for splitting by shares, including 300 random splits that always add up.
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build: 60 passed (30 per size, run as two commands). New journeys:
    - Course: a stranger reads the free lesson; the paid lessons' words are absent from the page and the API; buying from the locked lesson opens the day-0 lesson at once; the day-7 lesson says it opens in 7 days and still gives nothing away; a closed lesson cannot be ticked (403); a buyer cannot write a lesson (404); progress reads 1 of 3; the owner reads everything and sees 1 student.
    - Board: an outsider with an account and a signed-out caller get no message text and cannot write (403); supporting with $1 opens it; message and reply appear; a member cannot pin (403), remove the owner's message (403), send an empty or over-long message (400) or reply to nothing (404); the owner pins and removes; the writer removes their own reply.
    - Groups: $9 split 2 to 1 gives $6 and $3; leaving with a debt is refused (409) and allowed once even, after which the group answers 404 to that person; the history file has the right header and rows, and 401 when signed out.
- Bug found and fixed: the lesson tick box only changed after the server answered, so it looked stuck. It now changes at once and goes back if refused.
- Gate: PASS for 24b, 24c, 24d as scoped in `PRIORITIES.md`.
- Not covered: a lesson opening after its days was tested as a rule, not by waiting a week in a browser. Board messages have no reporting and no notifications. Lessons are text only.
- Open: 24e.
- Prateek must: nothing new.

## Campaigns: all-or-nothing funding (24a)

- Part: priority 24a. Decision record written first: `docs/decisions/01-campaigns.md`.
- Built or decided:
  - `Campaigns.sol`: pledges are held until the end time. Reached the goal: each pledge goes to the creator and writes that backer's receipt. Missed it, or cancelled: each pledge goes back whole. No owner, no pause, no upgrade.
  - A campaign block: goal in dollars (turned into QIE when started), end time, pledge amounts. The owner starts it on the chain from the builder and can cancel before the end.
  - A campaign page with progress, time left, the outcome, the visitor's own pledge and the list of backers; pledging uses the same pay screen.
  - A keeper: after the end, the server sends each pledge on or back by itself.
  - The proof page now lists escrow and campaigns (escrow had been missing since item 16).
  - Decisions:
    - **Money leaves one pledge at a time.** Paying everyone in one call would loop over a list a stranger can lengthen.
    - **No withdrawing a pledge before the end**, so a campaign cannot be made to look funded by money that then leaves.
    - **The server's automatic payouts give it no power**: the calls are open to anyone and can only pay the creator of a funded campaign or the backer of a failed one. The server only pays gas.
    - **The goal is fixed in QIE**, not dollars, because the contract cannot know the dollar price.
    - **The limits are printed on every campaign page**: a creator can self-pledge from another account, and funding does not promise delivery.
- Evidence:
  - `forge test`: 90 passed. 23 new for campaigns: goal missed by one wei refunds everyone in full; goal reached exactly pays the creator with a receipt naming the backer, not the caller; nobody can settle before the end even when funded; no early withdrawal; no double settle or refund; one campaign's pledges cannot be taken through another; cancel only by the creator and never after the end; a creator and a backer that refuse money block nobody and collect later; re-entry while being paid is refused; a random-pressure test (256 runs) where every wei pledged is paid out exactly once and nothing stays behind.
  - `script/mutate.sh`: 49 of 49 caught, 20 new for campaigns.
  - `pnpm test`: 71 passed; 4 new for the relayer's campaign rules (pays for a pledge with money, for the free calls, refuses money sent with a free call, an empty pledge, unknown calls and the same calls on a contract that is not ours).
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build and a fresh fork: 56 passed (28 phone, 28 desktop, run as two commands). New journey, on the real clock: two campaigns started with an end 80 seconds away; pledges are held (the creator's balance does not move, the ledger stays empty); the creator is offered no pledge buttons; after the end the $5 campaign shows funded, the creator's balance rises by exactly the total less 1%, each backer has a receipt and the ledger lists two; the $500 campaign shows missed and the backer's balance is exactly what it was before pledging; the pledge address leads back to the campaign after the end. Nobody pressed anything after the end.
- Bugs found and fixed:
  - The campaign editor asked the server about a block before it was saved and logged an error. The server now answers "not started".
  - An indexer test assumed two trusted contracts; it now checks against all three.
- Check run, and why it was enough: a new contract that holds money, so: hostile tests for every rule, a random-pressure test, a mutation check of each safeguard, relayer rule tests, and a browser journey on the real clock.
- Gate: PASS.
- Not covered: no outside audit. Cancelling a campaign was tested in the contract, not in the browser. Reward tiers (G7) and team members (G9) are not built. The keeper runs only when something makes the indexer read the chain, and handles 40 pledges per run; a very large campaign takes several runs.
- Open: 24b courses.
- Prateek must: nothing new. Note for the mainnet deploy he holds: there is now one more contract to deploy.

## Pay button and developer kit

- Part: priority 23.
- Built or decided:
  - Hosted checkout: another app links its customer to `/<name>/checkout` with a price, its own order id and a return address. The receipt's reference is made from the payee and the order id. After paying, the receipt shows a button back to the app, named by its address.
  - Public API, callable from any site: who a name pays, a receipt by number, and every receipt for an order with the total.
  - Webhooks: each payment to an account is sent to an address its owner sets, signed with a secret; five retries with longer waits; a test button; recent deliveries shown.
  - Developer kit in `sdk/`: one file with no dependencies, type declarations, a README and tests. A guide at `/developers`.
  - Batch payouts: a list of "name amount" lines is checked, totalled and paid with one approval for every four payments; each line gets its own receipt.
  - Decisions:
    - **No API keys.** Everything the API returns is already public on the chain, and a key would add an account system with nothing to protect.
    - **The return button appears only for the order the receipt really paid**, and only for an https address (or this machine, for testing). The payer is never redirected automatically.
    - **Webhooks may not reach this machine or a private network.** The address is checked when set and again at each send. A switch for local testing is on only in the test script.
    - **The relayer's limit of four calls per approval was left alone.** A bigger batch is paid in several approvals. Raising the limit would change a tested safety rule for a small convenience.
    - **Batch payouts to a plain address also go through the checkout**, so every line has a receipt.
- Evidence:
  - `pnpm test`: 67 passed. New: 7 for the address guard (loopback, private, link-local, metadata, IPv4 hidden in IPv6, documentation ranges, non-addresses), 3 for reading payout lines.
  - `node --test` in `sdk/`: 6 passed (link building, input refusal, price check with tolerance, API errors, webhook signature accepted, and refused when the body, secret, time or header is wrong).
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build: 54 passed (27 per size) in one run. New journeys, using the kit exactly as the guide says: set a webhook and receive a signed test; a $12 checkout paid by a new customer who is returned to the shop with the receipt number; `isPaid` false before and true after; the same answer by name and by address; the signed webhook arrives and verifies, and fails if its body is altered; a customer who edits the price to $0.50 pays and `isPaid` still says no; the return button is absent for another order, a script address and a plain http address; malformed checkout links give 404; a signed-out caller cannot read webhook settings; after removing the webhook no message is sent. Batch: eight lines give five ready and three flagged (unknown name, unreadable line, paying yourself); $12.25 paid in two approvals; five receipts in list order with the right payee and amount.
- Check run, and why it was enough: the webhook sender calls addresses users type, so the address guard got its own hostile tests; the checkout return and the price check were attacked in the browser.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: the address guard is unit-tested, but the live refusal of a private address was not run end to end because the test build allows local addresses. A name could be re-pointed between the check and the send (a known gap of checking before connecting). The public API has no rate limit of its own. Retries run only when something makes the indexer read the chain.
- Open: item 24.
- Prateek must: nothing new.

## Money between people: groups, splitting and paying back

- Part: priority 22.
- Built or decided:
  - Groups for shared costs: start one, invite by link, each person gives a name for the group.
  - Add a cost: what, how much, who paid, who shares it, equally or by exact amounts.
  - Balances told in plain words, with debts simplified to the fewest payments.
  - Pay back with one tap: it opens a money request from the person owed for exactly the balance, paid through the same checkout. The history can be saved as a CSV file.
  - Decisions:
    - **A debt goes down only when the chain shows the payment**: from the person who owed, to the person owed, worth the amount. There is no "mark as paid" button, which is the main complaint about bill-splitting apps.
    - **Paying back reuses money requests.** No new payment path and no new contract.
    - **A group is reached only through its invite link**, which carries a secret. Non-members get the same "no such group" answer whether or not it exists.
    - **All arithmetic is in whole cents**, so shares always add up to the cost and balances to zero.
    - **Only the person who added a cost can remove it.**
- Evidence:
  - `pnpm test`: 57 passed, 11 new for the arithmetic, including 200 random groups where simplifying never needs more than n - 1 payments and leaves every balance at zero.
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build: 50 passed (25 per size) in one run. New journey: two people join from the link with no account; a $30 dinner split three ways and a $9 taxi split $5 and $4 give the right three balances; an uneven split that does not add up cannot be saved; an outsider gets 404 for reading, the file, joining with a wrong secret and adding a cost; a member gets 403 removing another's cost, 400 for shares that do not add up or billing an outsider or a name with markup, and 409 settling a debt they do not have; an outsider paying someone's request does not clear that person's debt; the debtor's own $1 payment does, shows as "You paid" with its receipt, and lowers what the creditor is owed.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: a member cannot leave or be removed. A cost cannot be edited, only removed and added again. One pay-back is limited to $500. If someone else pays your request, the person owed has the money but your debt stays until a cost is added to correct it.
- Open: item 23.
- Prateek must: nothing new.

## Tools: statistics, earnings by source, audience

- Part: priority 21.
- Built or decided:
  - Statistics for the owner: page views, clicks per block with click rate, money and payments, over 7, 30 or 90 days, with a bar for each day.
  - Where the money came from: each block, bookings and paid questions together, and plain payments.
  - Audience: everyone who paid or follows, with total given, level, member and follower marks and when last seen; filters; the list saved as a CSV file.
  - Decisions:
    - **Only daily totals are stored.** No visitor is identified and no cookie is set. The same browser counts once a day per thing; the owner's own visits are not counted.
    - **Unnamed payers stay unnamed in the audience list**, as on the wall.
    - **Cells in the saved file that a spreadsheet could run as a formula are made plain text.**
    - **Pay on a schedule is not built on the vesting precompile**: it cannot run on a fork, so nothing about it could be tested. It needs our own contract and is listed under item 24.
- Evidence: `pnpm test` 46, `pnpm test:int` 35, `pnpm test:e2e` on the production build: 48 passed (24 per size) in one run. New journey: the owner's own visit counts nothing; one visitor loading twice is one view; a second visitor makes two; a link click and a product click are counted against their blocks at 50%; a $4 sale shows as received, as "1 payment, 50% of views" and under the product; the audience lists the buyer as a Friend who follows; the saved file has the right header and row; a signed-out caller gets 401 for the statistics and the file, and a signed-in account with no page gets 404.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: view counts can be inflated by someone who changes their browser signature on each request; they move no money and unlock nothing. The formula guard in the saved file has no test of its own. Counts are kept in memory for the one-a-day rule, so a restart can count a visitor twice that day.
- Open: item 22.
- Prateek must: nothing new.

## Spreading: follow and feed, Discover, website button, stream alerts

- Part: priority 20.
- Built or decided:
  - Free follow on every page, with a follower count. A visitor with no account makes one with their face; nothing is paid.
  - A feed of new posts, products, events, clubs, bookings and paid questions from followed pages, newest first.
  - Discover: trending (last 7 days), new and top, with search. An owner can take their page out.
  - A script for the creator's own website that draws a pay button, inline or floating, with their own words.
  - A live alert overlay for streams: each new payment pops up for six seconds, optionally read aloud.
  - Decisions:
    - **The website button opens the pay page in a new tab; it never shows the pay screen inside another site.** Our pages refuse to be framed, so a payer always sees our address when approving with a passkey. A framed pay screen is how a payer is tricked.
    - **Discover ranks by the number of different people who paid, never by money**, so one large payment cannot buy first place.
    - **The alert overlay needs no sign-in and shows only what the public wall shows.** A private note is announced as a payment without its words.
- Evidence:
  - `pnpm test` 46, `pnpm test:int` 35, `pnpm test:e2e` on a fresh production build: 46 passed (23 per size), in one run.
  - New journey: follow with no account and no money (0 to 1 follower); a new post appears first in the follower's feed and opens; the owner has no follow button on their own page; Discover lists the page, then does not after opting out; the copied script, served on a different origin from a real local server, draws a fixed-position button with the chosen words that opens the pay page in a new tab; the overlay shows a $3 payment with its note and a $5 payment whose private note appears neither on screen nor in the alerts API; unfollow empties the feed.
- Bug found and fixed: the new Discover setting was required in the page-save schema, so the builder stopped saving anything. Caught by the first run of the new journey; the setting is now optional and saved from its own screen.
- Harness note, not a product flaw: Chromium refuses to let a non-local page load a script from this machine, so the outside website in the test is a real server on 127.0.0.1.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: the button on a real public website; the overlay inside real streaming software; read-aloud was not listened to. Discover has no topics and no moderation or reporting.
- Open: item 21.
- Prateek must: nothing new.

## Coming back: levels, streaks, leaderboards, badges, stamp card

- Part: priority 19.
- Built or decided:
  - Levels: five named levels per supporter and creator, from the total a supporter has given. The supporter sees their level, a progress bar and what the next level takes, on the creator's wall.
  - A post can be for supporters at a level and above. The locked post says how much more it takes and links to paying exactly that.
  - A monthly streak: calendar months in a row with support. One missed month is forgiven once.
  - The wall's top supporters can be seen over 7 days, 30 days or all time.
  - Badges: the list of people an account supports with the level reached, in the app and on a public page.
  - Stamp card block: every payment of at least the card's amount is a stamp; a full card shows a signed code; the seller exchanges it once on the same screen used for tickets; then a new card starts.
  - Decisions:
    - **Nothing is stored for levels, streaks, badges or stamps.** All are worked out from receipts, so they cannot be handed out or edited. Only the exchange of a full stamp card is stored.
    - **A level is reached at 98% of its amount**, because a payment quoted as "$10" can be valued a few cents lower when it is recorded.
    - **Payments made without a name earn no public badge**, so the badge page never reveals what the supporter hid.
    - **No points currency.** Points with tiers and double days were left out: levels and the stamp card meet the same need and are easier to explain in one sentence.
- Evidence:
  - `pnpm test`: 46 passed, 13 new for the level and streak rules (thresholds, tolerance, gaps, year change).
  - `pnpm test:int`: 35 passed.
  - `pnpm test:e2e` on the production build: 44 passed (22 per size); the full run had 42 pass and one old journey fail on both sizes because of a selector that became ambiguous, fixed and rerun with the two new journeys: 6 of 6. New journeys: a post locked at level 2 has no body in the page; $3 makes a Friend and the post stays locked asking for $7 more; $7 more opens it; the streak shows; the 7-day board names the fan; the badge shows in the app and on the public page; a stranger sees the badge but not the post; an unnamed payment adds no badge. Stamp card: two $3 payments fill a card of two, a $1 payment adds nothing; a changed code and a code renumbered to card 2 are refused; the real code gives the reward once, then says already used; the next card starts at 0.
- Bugs found and fixed:
  - Tinted pills were white across the whole product: the plain pill style outranked the tint. Fixed in the stylesheet; seen in screenshots.
  - The stamp exchange table had the same name as the discount-code table and failed on first use. Renamed.
  - The level progress bar was empty right after reaching a level. It now shows the share of the next level's amount.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: the full suite was not rerun in one piece after the selector fix. Changing a stamp card's amount or size after people hold stamps recounts their cards. Streaks use UTC months.
- Open: item 20.
- Prateek must: nothing new.

## Trust: buyer-only reviews, first-time notice, public ledger

- Part: priority 18.
- Built or decided:
  - Product reviews with one to five stars. Only an account the chain shows bought the product at its price can write one; one per buyer, and writing again replaces it. Each review links to the receipt behind it. The seller can reply and cannot remove or edit a review.
  - The pay screen tells a signed-in payer whether they have paid this person before, alongside the existing "nobody has paid this page" notice. It warns and never blocks.
  - A public ledger page for every account: each payment received, with its receipt, and a link to the account on the explorer for what happens to the money afterwards.
  - Decision: **a seller cannot delete a review.** A reviews system the seller can prune proves nothing. There is no moderation path yet for an abusive review; that is listed below.
- Evidence: `pnpm test:e2e` on the production build: 40 passed (20 per size). New: a signed-in account that has not bought gets 403 when posting a review, and so does the seller for their own product; a buyer reviews, edits it (still one review, average updated); the seller replies and has no remove control; a stranger sees the review with a link to its receipt; the pay screen says "once before" to the buyer and "first time" to someone else; the ledger lists the sale and opens its receipt. `pnpm test` 33, `pnpm test:int` 35.
- Check run, and why it was enough: "only buyers can review" is a claim the product makes, so it was attacked by a non-buyer and by the seller.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: reviews exist for products only, not for bookings or paid questions. No way to report an abusive review. Name age is not shown.
- Open: item 19.
- Prateek must: nothing new.

## Item 17 complete: sale limits, order bump, files through escrow

- Part: priority 17, last pieces.
- Built or decided:
  - A product can have a most-buyers limit and a sale end time. A closed sale shows why, sells nothing by the button or the pay address, and stays open to those who already bought.
  - A product can offer another of the seller's products as an extra on the pay screen. Both are paid in one approval as two payments, so each has its own receipt and each unlocks on its own.
  - An answer to a paid question can carry a file. The buyer cannot see its name or fetch it until they release the payment.
  - Decision: **the buyer limit is enforced on the screens and at the pay step**, like club seats; two buyers in the same instant could both get the last one.
- Evidence:
  - `pnpm test:e2e` on the production build: 38 passed (19 per size). New: an $8 purchase of a $6 product with a $2 extra wrote two receipts in one approval and opened both; the limited product then showed sold out and its pay address led back to the product page; an ended sale did the same; the earlier buyer kept access. In the escrow journey: before paying, the deals API has neither the answer nor the file's name and the file address answers 403; after release the download equals the uploaded file byte for byte.
  - `pnpm test` 33, `pnpm test:int` 35, `forge test` 67, `script/mutate.sh` 29 of 29.
- Bug found and fixed: none in the product. One test waited for a stale "Saved" label; it now waits for the saved value.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered: a discount code applies to the main product only, not the extra. Session packages and milestone release are not built.
- Open: item 18.
- Prateek must: nothing new.

## Events and tickets

- Part: priority 17, second piece.
- Built or decided:
  - Event block: title, start time, place or link, ticket price or free, capacity.
  - A paid ticket is a checkout receipt for the event worth the ticket price. A free ticket is a place on a list kept by our server. Either way the guest gets a ticket with a QR code.
  - The organiser sees the guest list and checks guests in by ticket code: a real ticket works once.
  - Decisions:
    - **The ticket code is signed by our server** and names the event and the guest, so it cannot be invented or moved to another event. Check-in also re-reads the chain, so a ticket bought and then no longer backed by a payment is refused.
    - **Check-in is by pasting the code**, read with any camera app, because scanning inside the browser does not work on iPhones.
    - **Capacity is enforced when taking a ticket**: at the free sign-up and before the pay screen. Two people paying for the last paid ticket in the same instant would both get one.
    - **An online event's link is shown only on the ticket.**
- Evidence: `pnpm test:e2e` on the production build: 36 passed (18 per size). New: a free place taken with no money and a new account; a second guest finds it full; a paid ticket bought and shown; no ticket without paying; at the door a code with a changed signature is refused, the real one admits once, a second use says already used, and another organiser cannot use it; a guest who gives up a place frees it. `pnpm test` 33 and `pnpm test:int` 35 pass.
- Check run, and why it was enough: tickets are an access check, so forging, reusing and moving a ticket were each tried in a real browser.
- Gate: this piece PASS; item 17 continues.
- Not covered: a guest who cancels a free place after checking in stays marked as arrived. No reminders or messages to guests. No approval step or waitlist.
- Prateek must: nothing new.

## Splits and affiliate links

- Part: priority 17, first piece.
- Built or decided:
  - A seller can share each sale of a product with up to five people by name or address, and set a share for whoever refers a buyer. The terms are written to the checkout contract with one approval and paid out by the checkout inside each buyer's payment.
  - Anyone with a page sees their own referral link on a product that offers a share. The referrer travels with the buyer through the pay screen and a detour to add money.
  - The receipt lists who was referred by whom and who shared the sale, read from the transaction itself.
  - Decision: **a buyer can name themselves as the referrer and get the affiliate share back.** That is true of every affiliate scheme; the seller sets the share knowing it. The seller cannot be their own affiliate.
- Evidence: `pnpm test:e2e` for this journey on the production build: with 20% to a collaborator and 10% to the referrer on a $10 sale, the three balances on the chain rose by exactly 1/5 and 1/10 of the amount after the 1% fee, and the rest; the receipt names both; the buyer still received the product; naming the seller as referrer was dropped. The contract's own tests cover that nobody can set terms for someone else and that shares cannot exceed 100%.
- Check run, and why it was enough: fee and share arithmetic is high-risk, so the browser test compares balances on the chain to the wei.
- Gate: this piece PASS; item 17 continues.
- Not covered: shares on tips, clubs and bookings (the contract allows them; only products have the screen). Desktop size until the next full run.
- Prateek must: nothing new.

## Escrow in the app: bookings and paid questions

- Part: priority 16.
- Built or decided:
  - The relayer pays for opening and settling escrow deals; the indexer follows deals from the escrow's own events and trusts its receipts alongside the checkout's.
  - Booking block: the owner offers start times; a buyer picks one and pays into escrow. Cancel free until a set number of hours before; the seller can collect an hour after the start, or refund at any time. A booked time is not offered to anyone else, and comes back if the booking is refunded.
  - Paid question block: the asker writes a question and pays into escrow. The seller answers within the days set. The answer is revealed to the asker when they release the payment. No answer, a decline, or an unopened answer: the money returns.
  - A deals screen for both sides, with the actions each may take at that moment.
  - The pay screen states the terms in plain words before paying and says there is no referee.
  - Decisions:
    - **Answer first, reveal on release.** With no arbiter, this is the order in which neither side must trust the other first: the seller risks only their effort, the buyer only sees what they pay for. A buyer who never opens the answer gets their money back and never reads it.
    - **Bookings pay the seller after the session time unless cancelled in time.** A seller who does not show up can still collect; the buyer's protection is the cancel window and the seller's public record. This is stated on the pay screen.
    - **Times are stored in UTC and shown in the reader's own zone.**
    - **Escrow receipts count on the wall and totals, but do not open products or club seats**, which accept only checkout receipts.
- Evidence:
  - `pnpm test:e2e` on the production build: 32 passed (16 per size). New: a booking paid into escrow raises the contract's balance and not the creator's; the time disappears for a second visitor; the creator cannot collect yet; the buyer cancels and gets back exactly what was held; the time is offered again. A question cannot be sent empty; after the creator answers, the buyer's screen and the deals API contain no part of the answer; releasing pays the creator, empties the escrow and shows the answer; a declined question refunds the buyer in full.
  - `pnpm test` 33 (3 new: the relayer pays for escrow calls with the right value and refuses others). `pnpm test:int` 35. `forge test` 67. `script/mutate.sh` 29 of 29.
- Check run, and why it was enough: escrow holds money, so the contract got the deep path earlier and the app got a real-browser run that reads the contract's balance at each step. The clock rules (collect after the time, refund at expiry) are proven in the contract tests; the browser test does not move the chain's clock, because that would disturb every other test sharing it.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered:
  - Collecting after the session time and taking money back after expiry were not clicked in a browser.
  - Two people paying for the same start time in the same instant both get a deal; the seller must refund one.
  - No calendar file, reminder or video link for a booking.
  - Questions and answers are stored in plain text on our server.
- Open: item 17.
- Prateek must: nothing new.

## Escrow contract written and tested

- Part: priority 16, the contract.
- Built or decided:
  - `contracts/src/Escrow.sol`: holds a payment for something delivered later. No owner, no pause, no upgrade, native QIE only, fee and treasury fixed, the same 1% taken only when the seller is paid.
  - Three clocks fixed when the buyer pays decide who can move the money:
    - the buyer can release at any time, and cancel before the cancel time;
    - the seller can refund at any time, and claim from the release time if the deal has one;
    - anyone can send an expired deal back to the buyer.
  - A receipt is written only when the seller is actually paid, by the escrow as its own source.
  - Decisions:
    - **There is no arbiter and no dispute step.** Nobody can decide a deal, including us. The cost is stated to users before they pay: a booking pays the seller after the slot time unless the buyer cancelled in time; a request pays only when the buyer releases, and is refunded at the deadline otherwise.
    - **A refund can never be blocked.** If the buyer's address refuses the money it waits for them to collect. A payout to a seller who refuses money is undone, leaving the deal open for refund.
    - **No deal can lock money for more than a year**, and the seller's claim time must come before expiry.
    - **A deal with oneself is refused.**
- Evidence:
  - `forge test`: 67 passed (19 new for escrow) on a fork of QIE mainnet. Hostile cases: seller claiming early or on a buyer-release deal, a stranger trying every function, cancelling late, settling twice, a seller calling back in during a payout to settle another deal, a buyer that refuses its refund, a seller that refuses payment, nonsense clocks. A fuzz test over amounts, paths and waiting times asserts every wei ends with the buyer, the seller or the fee, never split between buyer and seller.
  - `script/mutate.sh`: 29 of 29 caught (12 new for escrow). One survived on the first run: with the re-entry guard removed nothing my test did could show it, because a deal's state already stops a second payout. The test now settles a different deal from inside the payout, which only the guard prevents.
- Check run, and why it was enough: this contract holds money, so it got the deep path before any screen uses it.
- Gate: contract part PASS; item 16 continues with the app.
- Not covered: an outside audit. Token deals (QUSDC). A seller who never claims loses the payment back to the buyer at expiry, by design.
- Open: wiring and the booking, message and request features.
- Prateek must: nothing new.

## Memberships built: clubs, seats, members-only posts, trials

- Part: priority 15.
- Built or decided:
  - Club block with one to three seats (name, monthly price, perks, optional member limit) and an optional free trial.
  - Post block: a preview everyone sees, the rest kept on the server and sent only to the audience chosen: everyone, or members at a seat and above.
  - Club page, joining for 1, 3 or 12 months, a member's days left, the owner's members list.
  - Decisions:
    - **Membership needs no new contract.** A seat is held by whoever our checkout's receipts show paid this owner for that seat, at least a month's price, within the time those payments cover. It is read from the chain every time. This keeps one checkout and one receipt for everything.
    - **Nothing renews by itself.** A member pays for a month, or several at once, and it lasts that long. Paying early adds to the end. Auto-renew by a token allowance (F6) is not built: QIE cannot be pulled from an account, and the token that could be is one almost nobody holds.
    - **A dearer seat reads everything a cheaper one can.**
    - **If a club is deleted, its posts stay closed.** They do not fall open to everyone.
    - **A free trial is granted by our server, once per account per club, never to a past payer.** It is the one kind of access not backed by a payment.
    - **A seat limit is enforced on the screens and at the pay step, not on the chain.** Two people paying in the same instant for the last seat would both get in.
    - **Browser tests now run against the production build** (`app/script/local-prod.sh`). It is faster, steadier and is what users get. The development server crashed once during a twelve-minute run; the cause was not established.
- Evidence:
  - `pnpm test`: 30 passed, 10 new on how long a membership lasts (under-paying, many small payments, paying early, paying after a lapse).
  - `pnpm test:int`: 35 passed, 11 new through the real relayer and chain: strangers read only public posts; a month's price opens that seat for thirty days and not the dearer one; thirty-one days later it has ended; the dearer seat reads everything; three months at once lasts ninety days; the cheap price does not buy the dear seat; a sliver, a payment to oneself and a payment for another club buy nothing; a deleted club keeps posts closed; a trial works once, ends on time and is refused to a payer; a hidden club keeps its members.
  - `pnpm test:e2e` on the production build: 30 passed (15 per size). New: the page's HTML and the API give no member text to a visitor; joining from a locked post opens it at once; the dearer post says the seat is too low, then opens after moving up; a free trial with no money; a full seat refuses a newcomer even at the pay address while its holder can still add a month.
- Bugs found by the tests and fixed:
  - A member who had just paid was told they were not a member for up to a second and a half; membership now reads up to the newest block.
  - Text typed into a post or product could be wiped by its own slow load. It showed only in the faster production build. What is typed now always wins.
- Check run, and why it was enough: access to paid content is high-risk, so every shortcut was tried at the server against the chain and again from a visitor's browser.
- Gate: PASS as scoped in `PRIORITIES.md`.
- Not covered:
  - No reminder reaches a member before their month ends unless they open the club page.
  - Member-only text is stored in plain text on our server.
  - The race for the last seat, as described.
- Open: escrow (16).
- Prateek must: nothing new.

## Selling complete: discount codes and posted goods

- Part: priority 14.
- Built or decided:
  - Discount codes: percent off, for one product or all, with a use limit and an end date. A code is bound to the buyer who uses it, and that buyer's payment is judged against the lower price. A code counts as used only when a payment made with it lands.
  - Posted goods: after paying, the buyer gives a name, address and country; the seller sees it on a parcels screen and marks it sent with a tracking number; the buyer sees the status.
  - Decisions:
    - **A paid post with a preview (E7) is a product that hands over text**, with its description as the preview. A separate post type arrives with memberships.
    - **Delivery addresses are the only personal data stored**, only for posted goods, readable only by the buyer and the seller, and accepted only from an account the chain shows has paid.
    - **Posted goods have one price.** Variants and per-country shipping rates are not built; the small print says where the seller ships.
    - Bundles and order bumps (E13) and quantity or time limits (E3) are moved to item 17.
- Evidence:
  - `pnpm test:e2e`: 26 passed (13 per size). New: an unknown code is refused; a 50% code takes $10 to $5 and the half-price payment opens the product; the same code, limited to one use, is refused for a second person; that person, signed in but not a buyer, gets 403 placing an order and sees no orders and no address; the seller sees the address, marks it sent, and the buyer sees the tracking number.
  - `pnpm test` 20, `pnpm test:int` 24. Lint and types clean.
- Bugs found and fixed:
  - The pay function kept an old copy of the discount state; it is no longer memoised.
  - The products API did not accept the new parcel kind.
  - A long-running server does not create tables added after it started; it must be restarted on deploy, which is the normal case.
- Check run, and why it was enough: codes change what a buyer owes and addresses are personal data, so both got a hostile second user in a real browser.
- Gate: PASS for item 14 as scoped above.
- Not covered:
  - A buyer who applies a code, then pays the full price from another device, is still judged against the lower price. Harmless.
  - Delivery addresses are stored in plain text in our database.
  - No email or message reaches the seller when an order arrives; they see it in the app.
- Open: memberships (15), escrow (16).
- Prateek must: nothing new.

## Selling, second part: keys, pay what you want, library, invoice

- Part: priority 14, continuing.
- Built or decided:
  - Licence keys: the seller pastes keys, each buyer who has paid is given one that stays theirs, repeats in the paste are counted once, and the product shows "sold out" and closes when none are left.
  - Pay what you want: the price is a floor; a buyer can pay more, never less.
  - Library of everything an account bought, each item re-checked on the chain when opened.
  - A printable invoice for every payment, with the item, both parties, the fee and the transaction, read from the chain. It says plainly that no tax is calculated.
  - Decision: **a sold-out key product closes on the screen, not on the chain.** Two buyers paying in the same moment for the last key can both pay; the second is told the seller ran out and that the receipt proves the purchase. A hard limit needs a contract and is planned with item 17.
- Evidence: `pnpm test:e2e` for this journey passed on the phone size: three keys pasted with one repeat gives two in stock; two buyers get different keys; a reload shows the same key; paying $1 for a $3 floor is not possible; a third visitor sees "sold out" with no buy button; the library opens the key; the invoice shows the item and seller.
- Check run, and why it was enough: one real-browser journey with two buyers and a chain behind it. Full regression runs with the next milestone.
- Gate: not yet; item 14 continues.
- Not covered: the race for the last key described above; desktop size for this journey until the next full run.
- Open: discount codes, paid posts with a preview, bundles, physical goods.
- Prateek must: nothing new.

## Selling, first part: products with gated delivery

- Part: priority 14, partly.
- Built or decided:
  - Product block: title, description, price, small print, and what the buyer gets: a file (up to 25 MB), a private link, or a text.
  - What the buyer gets is stored apart from the page and is never sent with it. It is returned only to the owner and to an account the chain shows has paid.
  - Product page, fixed-price pay screen, receipt that leads back to the purchase, download.
  - Decisions:
    - **Files are kept on the server's own disk behind one module** (`app/src/server/products.ts`), 25 MB a file and 500 MB an account. Chosen so selling works today with no outside provider; moving to object storage later changes that one module.
    - **Access is decided by the chain, then by value.** A receipt must come from our checkout, name this buyer, this owner and this product, and be worth at least 95% of the price at the dollar value recorded when it was indexed. The 5% allows for the price of QIE moving between the quote and the payment.
    - **A product's price cannot be changed by the link.** The pay screen ignores any amount in the address for a product.
- Evidence:
  - `pnpm test:int`: 24 passed. New, against the local chain through the real relayer: the owner can open; signed-out and strangers cannot; full price opens; 1% of the price does not; paying yourself with the product's reference does not; paying the owner for another product does not; a full payment still counts after a later small one; nobody but the owner can attach, a file uploaded by someone else cannot be attached, a `javascript:` link is refused.
  - `pnpm test:e2e`: 22 passed. New: a creator uploads a file and writes a private text; the public page's HTML does not contain the text; the file's own address answers 401 signed out and 403 signed in without buying, and 404 when asked for under the wrong product; a link asking for $0.50 still charges $4; after paying, the download equals the uploaded file byte for byte; buying one product does not open the other.
  - `pnpm test` 20 passed. Lint and types clean.
- Bug found and fixed: the editor asked the server about a new product before it was saved to the page.
- Check run, and why it was enough: paid content is a high-risk area, so each way of getting it without paying was tried at the access function and again from a browser.
- Gate: not yet; item 14 continues.
- Not covered:
  - A buyer can share what they bought. Nothing prevents that.
  - If the price of QIE falls more than 5% between quote and payment, a real buyer would be told they underpaid. Not seen; the window is seconds.
  - Files are not scanned for malware and are served as downloads only.
  - A purchase shows on the wall as an ordinary payment.
- Open: the rest of item 14.
- Prateek must: nothing new.

## Tier 2 built: getting paid

- Part: priority 13.
- Built or decided:
  - Goal block with a live bar, amount raised and number of people, read from receipts for that block.
  - The creator's own word for one unit ("1 coffee", "3 coffees").
  - Notes can be private (only the two people in the payment see them) and a payer can ask not to be named. Both are honoured on the page, the public wall, the receipt and the alert. The owner sees the note and the flags.
  - Public wall page with the top three supporters; hide and show a note again.
  - Money requests: an amount and a reason, a link to send, paid through the same checkout with a reference made from the request, marked paid by the indexer when that payment lands, cancellable.
  - People paid before are one tap away on the keypad.
  - An alert inside the app the moment a payment arrives, with one tap to say thanks.
  - Share card image for every page. Total received can be shown publicly if the owner turns it on.
  - People who only pay (no page) can use the money, send and keys screens.
  - Decisions:
    - **No extra "tip the platform" ask (D19).** The fee is one fixed 1%, shown before paying. A second ask would contradict "one fee, nothing hidden".
    - **Alerts work only while the app is open.** Push to a closed phone needs a messaging provider, which is not chosen yet.
    - **Dollar values are rounded to the nearest cent and the nearest 0.01 QIE**, so a $3 button reads $3.00.
- Evidence:
  - `pnpm test:e2e`: 20 passed (10 per size). The new journey checks, between three browsers: the unit word, a $10 gift to a goal with a private, unnamed note; the alert reaching the creator; the goal bar and public total moving; a stranger seeing neither the note nor the payer on the page, the wall or the receipt; the creator seeing both; a request paid and marked paid; a cancelled request refusing payment; a pay-only user paying again from the keypad.
  - `pnpm test` 20 passed, `pnpm test:int` 17 passed.
- Bugs found by the tests and fixed:
  - After a detour to add money, the pay screen came back to the treat jar instead of the goal that was being paid.
  - Notes failed to save on a database made before the new columns existed; the migration now covers that table.
  - No alert for the very first payment an account ever received.
  - A goal showed $10.17 for a payment shown to the payer as $9.99, because the indexer and the pay screen used different price sources. Both now use the same one.
  - A pay-only user was bounced from the keypad to the claim screen.
  - The alert sat off-centre; "1 payments".
- Check run, and why it was enough: privacy of notes is a promise to users, so it was attacked from a stranger's browser on three surfaces. Requests move money, so paid and cancelled states were both exercised against the chain.
- Gate: PASS.
- Not covered:
  - The share card uses a system font, not the brand font. It was looked at once for a name page.
  - Requests cannot be sent to a specific person or reminded from inside the app; the asker shares the link.
  - A private note is kept from other users of the app, not from us: it is stored on our server in plain text.
- Open: tier 3.
- Prateek must: nothing new.

## Kernel complete: names, indexer rebuild, money links, security headers

- Part: priorities 7, 9 and 10. Priorities 1 to 12 now all pass (5 conditionally: no physical phone).
- Built or decided:
  - **Money links** for paying someone who has no account. QIE waits at a fresh address whose key is in the link after the `#`, which browsers never send to a server. The receiver collects into a new or existing account; the sender can take an uncollected link back. No contract, nothing held by us. Chosen over an escrow contract because it needs no trust in new code and works today.
  - **Linking a `.qie` name**: a page moves to a name only when that name resolves to its account on the chain at that moment. A squatter on the same handle is moved aside for the name's owner.
  - Security headers: a content policy that only allows the app's own scripts and the chain endpoints; no framing; passkey use limited to this site.
  - Relayer limits can be set through the environment.
- Evidence:
  - `pnpm test:e2e`: 18 passed. New: money link made, collected by a stranger with a new passkey (chain balance checked), second opening finds nothing, damaged link refused, another link taken back; a name refused while owned by someone else, then adopted after it is moved on the chain, old handle 404.
  - `pnpm test:int`: 17 passed. New: the index equals the chain row for row; a receipt written by an untrusted contract is not indexed; the index is thrown away and rebuilt identically; reads continue when the first RPC endpoint is dead.
- Bugs found by the tests and fixed:
  - **An edit made within half a second of leaving the builder was lost**, and the look picker could overwrite newer blocks with an older copy. Pending changes are now sent when the screen is left, and each screen saves only its own field. A regression test covers both.
  - Opening a second money link in the same tab did not re-read it.
  - A collected link still looked open because the unspent part of the network fee stayed behind. Amounts below 0.01 QIE are treated as empty.
  - The full test run tripped the relayer's per-connection limit (60 an hour), which is the limit working; test runs now raise it.
- Check run, and why it was enough: money links move money with a key in a URL, so they got a real-browser run with chain checks, a double-collect attempt and a damaged link. The rest got the tests listed.
- Gate: kernel PASS.
- Not covered:
  - A money link is a bearer link: anyone who sees it first can collect. The screen says to send it to one person. It is not protected against a link-preview service opening it, which cannot collect without a passkey prompt.
  - Name linking was tested by acting as the name's owner on the local chain; the real transfer from QIE Wallet was not performed.
- Open: tier 2 onward.
- Prateek must: nothing new.

## App built: pages, builder, money, wall, keys, send, landing

- Part: priorities 1, 6, 8, 11, 12 complete; 7, 9, 10 partly.
- Built or decided:
  - Screens: landing, claim (name then passkey), page builder with live save and preview, look picker (four flavours), share with QR, public page, pay, add money, receipt, money dashboard, owner's wall with replies, keys and backup, send or request keypad, written limits, proof page reading the chain live.
  - Design system from the kawaii prototype as tokens in `app/src/app/globals.css`; a dark palette was added.
  - `README.md` with clean-checkout steps; `app/.env.example`.
  - Decisions:
    - **Only block types that work are offered** (treat jar, link, note). Products, clubs and bookings are added to the builder when their parts pass, never as placeholders.
    - **Blocks are moved with arrow buttons**, which work with a keyboard and a screen reader; the prototype's drag-to-move is not built.
    - **Spare key = a second passkey**, created by the same browser prompt, which lets the device choose where to keep it (this device, a phone, a security key). A backup wallet address can be added too. The server records an extra passkey only after the chain confirms it is an owner.
    - **Sending to a plain address is a direct transfer** with no fee and no receipt; sending to a name or a page goes through the checkout.
    - **Signing up signs the browser in without a second prompt.** A record is created only for a wallet that has none; every action on money still needs the passkey and is checked on-chain.
- Evidence:
  - `pnpm test:e2e`: 12 passed (6 on a phone size, 6 on desktop).
    - Creator journey: claim, edit, reorder, bad link refused, look, share, a fan in a second browser pays $5 with a note, the creator sees it without refreshing, replies, the reply shows publicly, a stranger's attempts to reply or edit are refused (403, 404), spare passkey and backup wallet added on-chain and one removed, pay `anish.qie` from the keypad, request link, sign out and back in.
    - The creator was paid before their account existed on the chain; the test asserts the balance arrived and the code was still absent.
    - Misleading names refused: a real `.qie` name owned by someone else, reserved words, too short; capitals and symbols cannot be typed.
    - Unknown names return 404.
    - Visual run, light and dark: 15 screens each, no sideways scroll, no text outside the screen, clean console.
  - Every screenshot was read. Found and fixed: fonts not loading (variables set on the wrong element), the welcome message lost to a competing redirect, dark-mode text invisible on the share screen, "1 payments", a decoration covering text on the landing mock.
  - `forge test` 48 passed and `script/mutate.sh` 17 of 17 caught, after formatting.
- Check run, and why it was enough: real-browser journeys for behaviour, a chain read for every money claim, and a person's read of every picture. Screens that only show data got the fast path.
- Gate: PASS for 1, 6, 8, 11, 12.
- Not covered:
  - Physical phones, Safari, Firefox. A screen reader. Slow networks.
  - Avatar upload (the mascot is shown for everyone until file storage is chosen).
  - Un-hiding a hidden note. Drag to reorder.
  - QUSDC and swap payments from the browser.
  - The landing page's desktop and phone layouts were read in light mode; dark was read for the app screens only.
- Open: name linking screen, indexer rebuild and failover tests, claim links, then tier 2.
- Prateek must: nothing new.

## Kernel built: contracts, relayer, passkey payments end to end

- Part: priorities 2 to 6 (account stack, checkout and receipts, relayer, passkey in the browser, hero journey).
- Built or decided:
  - `contracts/`: `Checkout.sol`, `Receipts.sol`, `account/TapWallet.sol`, `DeployLib.sol`, deploy script, `script/dev-chain.sh` (a local copy of QIE mainnet with the product deployed by real transactions), `script/mutate.sh`.
  - `app/` (Next.js 15): relayer with allow-list, limits and gas sponsoring; passkey sign-up and sign-in; name pages; pay, add-money and receipt screens; receipt indexer.
  - Decisions, each made for the product and recorded here because Prateek was away:
    - **Receipts are their own contract.** Any contract may write one and each names its writer; the product trusts only its own. This lets escrow and passes write receipts later without redeploying anything. Receipts are records, not tokens.
    - **Fee and treasury are fixed forever in the checkout** (1%). Raising it needs a new deployment that users move to by choice.
    - **Notes are kept off-chain; only a salted hash goes on-chain**, signed as part of the payment. A note cannot be attached to a payment its payer did not make, and private notes do not leak.
    - **Shares and affiliates are in the checkout now**, set only by the payee for their own incoming payments, because the checkout cannot be changed later.
    - **The wallet is the Coinbase Smart Wallet with two changes**: the EntryPoint is set at deployment (QIE has none at the usual address, and whether QIE accepts the pre-signed transaction that would place it there is UNKNOWN), and passkey signatures must carry user verification.
    - **The contract does not check which site a passkey belongs to.** The device enforces that binding; a contract check would tie every wallet to one web address forever. The server checks it at sign-in.
    - **Swap bounds: 12 hours feed age, 8% above the feed.** The live feed was read: updates come 12 minutes to 8 hours apart. The payer's own limit is the value they send; the feed bound is a second defence.
    - **Dollar prices use the feed while it is under two hours old, then the pool's mid price.** What a payer signs is always an exact QIE amount, and the screen says so.
    - **A handle that is also a real `.qie` name can only be taken by the account that owns that name.**
    - **Any existing `.qie` name has a pay page** even if its owner never joined: `/<name>.qie` is resolved on the chain.
    - **Database: SQLite through Node's built-in module**, behind a small data layer. It holds no keys and no money.
- Evidence:
  - `forge test`: 48 passed (31 checkout and receipts, 17 wallet and sponsor) on a fork of QIE mainnet.
  - `script/mutate.sh`: 17 safeguards broken one at a time; a named test failed each time. Two tests were too weak on the first run (self-affiliate, faked receipt source) and were strengthened.
  - `pnpm test`: 20 relayer allow-list and limit tests. `pnpm test:int`: 12 relayer tests against the local chain (sponsor, submit, replay, tampering, wrong key, no user verification, rate limit, unsponsored path).
  - `pnpm test:e2e`: in Chromium with a virtual passkey that verifies the user, on phone and desktop sizes: a newcomer opened `anish.qie`, made a passkey, was sent QIE, paid, and the test then read the chain: the name's owner received 99%, the receipt names the new account, and the payer's balance fell by exactly the payment, so no gas was charged. Browser console stayed clean.
  - Deployed sizes: EntryPoint 15,850 bytes, wallet 13,949, checkout 8,389, all under the limit, compiled for Shanghai.
- Check run, and why it was enough: the deep path, because every part here moves money or checks signatures: fork tests, hostile cases, fuzzing of amounts and shares, a mutation check, integration tests through the relayer, and a real-browser run.
- Gate: priorities 2, 3, 4 and 6 PASS; 5 CONDITIONAL PASS (no physical phone); 1 in progress.
- Discoveries and what they changed:
  - The EntryPoint needs OpenZeppelin 4 while the rest uses 5; both are pinned in `contracts/script/install-deps.sh`.
  - The wallet source fixes its compiler at 0.8.23, so all product contracts use 0.8.23.
  - The QIE reverse-lookup API returns every name an address owns (76 for one address) with no primary. Receipts therefore show the name that was actually used to reach the account, remembered when it resolved on-chain.
  - Port 3000 on this machine is used by another program; the app runs on 3210.
- Not covered:
  - A physical iPhone or Android phone, Safari and Firefox.
  - Whether the local chain used QIE's built-in P-256 check or the library fallback inside the wallet; both give the same answer, and the built-in check was verified on mainnet earlier.
  - QUSDC and swap payments from the browser (covered in contract tests only).
  - Dark mode, an outside audit, mainnet.
- Open: page builder, dashboard, keys and recovery screens, landing page, the tiers after the kernel.
- Prateek must: nothing new.

## Remaining study: wallets, card providers, checkouts, law

- Part: planning and experiments.
- Built or decided: `research/passkey-wallets/README.md`, `research/checkouts/README.md`, one more fork test (`Standard4337.fork.t.sol`). **Decision: use the standard audited wallet stack** (EntryPoint 0.6, Coinbase wallet and factory, our relayer, a paymaster) in place of our own account.
- Evidence:
  - Coinbase wallet, its owner management, its message signing and its WebAuthn verifier read in full, at the commits recorded in the study.
  - Fork test: the exact code deployed on Ethereum, placed on a QIE fork, created a wallet and paid `anish.qie` in one operation. 574,120 gas.
  - Card providers: Guardarian, MoonPay, Mercuryo, Ramp, ChangeNOW and Alchemy Pay checked. None sells QIE. Alchemy Pay sells USDT on Tron by card, which a paid `.qie` name can receive.
  - Real supporter checkouts captured on Buy Me a Coffee and Ko-fi.
- Check run, and why it was enough: one fork test for the wallet decision; reading and captures for the rest.
- Gate: not a build milestone.
- Discoveries and what they changed:
  - A standard, audited wallet already does most of what was on our "not built" list: several owners, recovery by a second key, message signing, receiving names. Building our own would be worse and slower.
  - The reference wallets do not check which site a passkey belongs to and do not require face or fingerprint. Ours will require face or fingerprint.
  - No card path to QIE exists among six providers. A card path to a creator exists through USDT on Tron, outside our checkout.
  - Both reference checkouts share one pattern: one button showing the amount, preset amounts, optional message, the creator's face on the sheet, no account.
  - Law, from secondary sources: the user's independent control is what matters. The architecture already keeps it.
- Reading by the main session after this entry: the screens, flows and rules sections of the Buy Me a Coffee and Ko-fi studies in full; the editor, checkout, flows and rules parts of the Gumroad study; the pay, request, code, balance and rules parts of the Cash App study. The Patreon study's body is still unread by the main session.
- Open: deploy the standard stack from source on the fork; a paymaster; real phones; the factory, audits, and the other wallets' code still unread; four more providers' lists need keys; other reference checkouts; a lawyer; QIE's Telegram and Discord.
- Prateek must: nothing new.

## Broad sweep: names, on-ramp, QIE Pass, rival videos

- Part: planning and experiments.
- Built or decided: two more fork tests (`experiments/fork/test/NameOwnership.fork.t.sol`). Findings folded into `experiments/README.md`, `PRD.md`, `ARCHITECTURE.md`, `FEATURES.md`, `research/field/WINNING.md` and the QIE notes.
- Evidence:
  - A `.qie` name was moved to a contract account on the fork, resolved to it, and a payment to the name paid that account. A payment prepared for the old holder was refused.
  - The name registry's verified source read: names are transferable tokens, 13,840 exist, and only QIE's own service creates them.
  - Guardarian's API answers "has no payment options" for dollars or euros to QIE.
  - QIE Pass API learned from two rivals' code. One of them says it is still waiting for its keys.
  - 18 rival demo videos checked: two to four minutes long, almost all with 0 to 14 views.
  - `forge test`: 13 passed, 5 skipped under the default profile; the 5 passkey tests pass under `p256`.
- Check run, and why it was enough: fork tests for the name question because money follows the answer; read-only checks elsewhere.
- Gate: not a build milestone.
- Discoveries and what they changed:
  - A passkey account can hold a name. The account needs the standard token receiver hook. Open question closed.
  - There is no confirmed way to buy QIE by card. This replaced "card on-ramp" in the plan with three working ways in (exchange transfer, claim link, another chain) and is now the largest open risk.
  - Veriga already gives shops an account with nothing installed, from a key kept in the browser. The earlier claim that no rival does this was wrong and is corrected. Our lead is the passkey, payers' accounts, pay by name and pages.
  - No rival has an audience for its demo either.
- Open: a card provider for QIE; QIE Pass keys; real phones; recovery; a real creator's story; the last winner's product still not found; QIE's Telegram and Discord not read (no tool for them in this session); reference apps' checkout screens not captured.
- Prateek must: nothing new. The sign-ups and conversations listed earlier still need a person, and they are the only things that do.

## Direction and competitors checked against evidence

- Part: planning.
- Built or decided: `research/field/WINNING.md`. Five features added (M1 to M5), making 181. `PRD.md` gained "What decides first place". QIE Pass moved from optional to required.
- Evidence:
  - QIE's own release on the last round: first place went to a broad payments platform praised as "the most technically complete" and as "infrastructure capable of supporting an entire ecosystem". Four of the top five were payment products. Three used QIE Pass. Two were praised for needing no wallet.
  - QIE says this round rewards launched startups with "measurable adoption before judging".
  - Transactions on every rival's mainnet contracts, counted from the explorer: the highest is 268; the best-engineered entries have 5 to 70, all their own.
- Check run, and why it was enough: documents only. Feature ids re-checked by script: 181, none unplaced.
- Gate: not a build milestone.
- Discoveries and what they changed:
  - Breadth is an asset, not a risk. An earlier note said a long feature list could not win; the last winner disproves it. Corrected in `research/field/README.md` and the PRD.
  - Gasless is not new on QIE; the last winner had it. It is no longer described as a difference.
  - No rival has users. Real adoption before judging is the largest opening and is now the first item in "What decides first place".
  - QIE's roadmap includes passkey sign-in for its own wallet. Recorded as a risk to raise with QIE's staff.
- Open: the last winner's product could not be found, so whether it is still live is unknown. No rival video watched, no rival app used. QIE's staff not asked anything. No creator spoken to.
- Prateek must: sign up for the QIE Pass partner sandbox; open a line to QIE's staff (their Discord or Telegram) for three questions: which judging weights apply, how the live demo runs, and how they see passkey payments next to their own wallet's roadmap; name five creators or freelancers he can reach who might try it.

## Rivals studied, experiments run, plan rebuilt around a new hook

- Part: planning and experiments.
- Built or decided:
  - The hook changed from "a page that takes money" to **"pay anyone by name, with your face: no wallet app, no seed phrase, no gas"**, with one guarantee: money reaches the owner in the same transaction and nobody can hold or freeze it.
  - Native QIE is the default money. Swaps inside checkout are capped at about $20.
  - New documents: `ARCHITECTURE.md`, `THREAT_MODEL.md`, `experiments/README.md`, `research/field/README.md`. `PRD.md` rewritten. `FEATURES.md`, `CLAUDE.md` and the QIE notes updated to match.
- Evidence:
  - `experiments/fork`: 16 tests on a fork of QIE mainnet. 11 run under Shanghai rules; 5 passkey tests run under the `p256` profile. All pass.
  - A real Chromium passkey paid the real name `anish.qie` through a relayer: 290,194 gas, owner paid in the same transaction, receipt owned by the passkey account.
  - Replay, a changed amount, a passkey from another site and an expired request were refused. Three safeguards broken on purpose; a test caught each.
  - Gas per relayed payment about $0.00005 at the live gas price.
  - Swap cost from live quotes: 0.7% at $20, 2.5% at $100, 11% at $500.
  - 39 hackathon submissions read; none is a personal page or uses passkeys. Ten rival repositories cloned; one contract read in full.
  - Guardarian's public currency list includes native QIE.
- Check run, and why it was enough: fork tests with hostile cases and a mutation check on the passkey account, because it is the highest-risk part. Enough to prove the hook is possible on QIE. Not enough to ship: experiment code, no audit, no real device.
- Gate: not a build milestone. The conviction gate is closer but not passed.
- Discoveries and what they changed:
  - "A link page with crypto tips" has been built several times outside QIE and most are dead. The page is no longer the hook.
  - People hold only about 300 QUSDC. QUSDC is no longer the default money.
  - QIE runs Shanghai rules. Testnet lacks the name registry, QUSDC and the exchange. Testing moved to a mainnet fork.
  - Names resolve inside a contract through the Zone registry, which the first notes had missed.
  - A contract cannot stake funds of its own through the staking contract. The "idle balance earns by staking" feature was narrowed to wallet users.
  - QIE's partner identity API has a self-serve sandbox. Partner access is a sign-up, not a negotiation.
  - The strongest entries share a pattern: one sentence, one guarantee, a real-world story, a judge path with no wallet, evidence in the repository, written limits.
- Open:
  - The passkey flow on a real phone, Safari and Firefox. More than one key. Recovery.
  - Whether a `.qie` name can point at a contract account.
  - The card on-ramp end to end.
  - One real mainnet payment.
  - Visual design directions. Product name.
  - Hands-on use of the reference products and their checkout screens.
  - The base studies (Buy Me a Coffee, Ko-fi, Gumroad, Patreon, Cash App) read in full by the main session.
  - Law, abuse policy, outside review, real creators asked.
  - Questions for QIE: which judging weights apply, the demo format, whether a contract account can hold a name.
- Prateek must: read `PRD.md` sections 1, 4 and 12 and say whether the new hook is right; sign up for the QIE Pass partner sandbox if we want verified identity; say when a real mainnet payment may be made and supply a funded key through the environment.

## Product documents written

- Part: planning.
- Built or decided: `PRD.md`, `FEATURES.md` (176 features), `BUILD_GUIDE.md`, this log, and the project rules in `CLAUDE.md`. The base is a Linktree-style page with one checkout and one receipt; the kernel is name, page, block, checkout, receipt.
- Evidence: every feature id in `FEATURES.md` is placed in a PRD tier (checked by script: 176 ids, none unplaced, none invented).
- Check run, and why it was enough: documents only, so the id check and a read-through.
- Gate: not a build milestone.
- Discoveries and what they changed: the feature count had been stated as 188 without counting. The real count is 176. Corrected everywhere.
- Open: the nine experiments in `PRD.md` section 12. No architecture, no code, no design direction, no product name.
- Prateek must: read `PRD.md` and say whether the concept and the kernel are right; decide the product name; decide whether to apply for QIE partner access.

## 24 products studied

- Part: research.
- Built or decided: a `STUDY.md` for each of 24 products in `research/products/`, an index and cross-product findings in `research/README.md`, and a screenshot gallery at `research/gallery.html`.
- Evidence: 94 videos with transcripts and comments, 3,380 video frames, 168 App Store screenshots, 130 live site captures. Each study has all 16 sections (checked by script).
- Check run, and why it was enough: section count per file; one study read in full; the growth and quality-bar sections of all 24 and the how-to-beat-it sections of eight read while writing the feature list.
- Gate: not a build milestone.
- Discoveries and what they changed: the payer never needing an account is the strongest shared pattern, and QIE breaks it (no gasless sending, no cards). This became the top risk in the PRD.
- Open: no product was used hands-on. The checkout a payer sees was not captured for any product. App Store reviews are missing for 12 apps. Reddit and Google Play were not collected. Several pages were blocked from India (Cash App, parts of Ko-fi, Kickstarter, Polymarket).
- Prateek must: say whether to sign up to the reference products with disposable details to capture the logged-in and checkout screens.

## QIE studied and tested

- Part: research.
- Built or decided: seven notes files in `qie/notes/`, with all of QIE's docs, repositories and API specs saved under `qie/`. Both of QIE's MCP servers installed (`qie-wallet`, `qie-docs`).
- Evidence: live read calls on mainnet on 2026-11-26: five RPC endpoints, seven price feeds, name resolution both ways, a swap quote and build, four lending markets, and the bech32, bank, staking, distribution, IBC, vesting, governance and P-256 built-in contracts.
- Check run, and why it was enough: read calls only. Enough to know what exists; not enough to know that anything works end to end.
- Gate: not a build milestone.
- Discoveries and what they changed: the P-256 passkey check is live (it had first looked inactive because it returns empty for an invalid signature). Blocks come every 3.65 seconds, not the 1 to 2 the docs claim. The QIE price feed was almost three hours stale. Four of six testnet endpoints were down. The exchange holds about $26,000 and about 8,900 QUSDC exist. Multicall3, Permit2, the CREATE2 deployer and the ERC-4337 EntryPoint are not deployed.
- Open: no state-changing transaction has been sent. Nothing was done on testnet beyond checking the endpoints answer. The QUSDC vault address, the Safe contract addresses and partner access are unknown.
- Prateek must: nothing yet.
