# Testing record

Commands, results and limits, newest first. Reproducible from this repository.

## Full QA run and hostile suite

```sh
cd app
E2E_VIDEO=1 npx playwright test                                   # 104 pass, 9 skipped (live-only and real-name-owner tests)
npx playwright test e2e/hostile.spec.ts --project=phone --project=desktop   # 18 pass
npx playwright test e2e/audit.spec.ts                             # every screen, both themes, both sizes, 320px
```

- The hostile suite calls 34 write doors with 9 kinds of junk and no session, 13 private reads with no session, 31 public reads with nonsense, and checks a second signed-in user cannot read, change or delete the first one's page, product text or codes. Markup shows as text; `javascript:` links are refused. Face ID failing, a double tap, the relayer down, the connection lost mid-payment, two tabs and a forged session each end in a plain message with no money moved.
- Every public route of the live site was opened at phone and desktop size in light and dark: no script errors, no failed requests, no sideways scroll, 52 links and none dead. Every command in `JUDGE.md` was run on mainnet and gave the result it states.
- Fixed from this run: whole-screen colours that stayed bright in dark mode, three labels below contrast on those screens, and a missing heading on receipts.
- Not covered here: a real phone's Face ID, paying journeys on the live site beyond the smoke tests, a QIE Wallet payment from the real extension, throttled networks.

## QIE Wallet sign-in and QIE Pass

```sh
cd app
npx vitest run src/server/qiepass.test.ts src/server/marks.test.ts          # 28 pass
npx vitest run --config vitest.int.config.mts src/server/walletlogin.int.test.ts   # 13 pass; needs the local chain
npx playwright test e2e/wallet.spec.ts e2e/qiepass.spec.ts --project=phone --project=desktop   # 10 pass
# on QIE testnet (app served by script/testnet-prod.sh, keys from ../.secrets/testnet.env)
E2E_NETWORK=testnet npx playwright test e2e/wallet.spec.ts e2e/hero.spec.ts --project=phone --project=desktop   # 8 pass
```

- The wallet in these tests is a stand-in injected into the page (`addTestWallet` in `e2e/helpers.ts`), backed by a throwaway key. It announces itself and answers as QIE's integration guide describes. It is not the QIE Wallet extension.
- The QIE Pass tests talk to a stand-in service on this machine. They prove our side only.
- Not driven with a wallet: escrow, campaigns, streams, clubs, batch payouts, and a purchase stopping part-way.
- Whole suite after these changes, local copy: 33 phone, 34 desktop, 16 audit and other-browser, 134 unit, 48 chain. All pass.

## Kernel (2026-11-27)

```sh
contracts/script/install-deps.sh          # pinned dependencies
cd contracts && forge test                # 125 tests on a fork of QIE mainnet
cd contracts && script/mutate.sh          # 68 broken safeguards, each must be caught
contracts/script/dev-chain.sh             # local copy of mainnet with the product deployed (keep running)
cd app && pnpm test                       # 100 unit tests: relayer policy, membership length, levels and streaks, bill splitting, webhook address guard, payout lists
cd app && pnpm test:int                   # 35 tests against the local chain: relayer, indexer, failover, products, clubs
cd app && script/local-prod.sh           # production build served against the local chain (keep running)
cd app && pnpm test:e2e                   # 70 journeys in Chromium with a virtual passkey (phone and desktop), plus 9 in Safari's engine and Firefox; about 22 minutes
cd app && script/testnet-prod.sh   # in another terminal: the app against QIE testnet
E2E_NETWORK=testnet TESTNET_DEPLOYER_KEY=… pnpm test:e2e   # the same journeys on QIE testnet
cd app && npx playwright test e2e/audit.spec.ts   # the polish audit: 63 screens, both themes, both sizes, accessibility and tap targets
cd sdk && node --test                     # 6 tests of the developer kit
```

| Suite | Result |
| --- | --- |
| `forge test` | 111 passed, 0 failed |
| `script/mutate.sh` | 76 of 76 caught |
| `pnpm test` | 33 passed |
| `pnpm test:int` | 35 passed: relayer, indexer truth and rebuild, RPC failover, product access, club membership |
| `pnpm test:e2e` (production build) | 79 passed (70 Chromium, 9 other engines): session packages, commissions in steps, gifts, year recap, events by city, pay over time on the real clock, courses, a supporters' board, all-or-nothing campaigns run to their real end time, hosted checkout, public API, webhooks and batch payouts, groups, splitting and paying back, statistics and audience, follow and feed, Discover, website button and stream alerts, levels, streak, badges and stamp card, buyer-only reviews, first-time notice and public ledger, order bump, buyer limit and sale end, files through escrow, events and tickets with check-in, splits and affiliate links, escrow bookings and paid questions, clubs, seats, trials, members-only posts, licence keys, pay what you want, library, invoice, discount codes, parcels, selling and buying a file and a text, hero journey, creator journey, misleading names, unknown names, unsaved-edit regression, money links, name linking, tier 2 (goals, private notes, requests, alerts), and a light and dark visual run, each on phone and desktop sizes |

Limits:

- The fork copies mainnet at the moment `dev-chain.sh` starts. Prices and pool sizes differ between runs; tests that need a fresh feed pin it.
- The passkey is Chromium's virtual authenticator with user verification on. No physical device was used.
- The local chain runs newer rules than QIE so that it has the P-256 check at the same address; the contracts are compiled for Shanghai.
- Nothing was sent to the real chain.

## Experiments on a fork of QIE mainnet (2026-11-26)

```sh
cd experiments/fork
forge test -vv
FOUNDRY_PROFILE=p256 forge test -vv --match-test passkey
FOUNDRY_PROFILE=p256 forge test -vv --match-contract WebAuthnForkTest
```

| Suite | Result |
| --- | --- |
| Default profile, Shanghai rules | 11 passed, 5 skipped (the passkey tests need the `p256` profile) |
| `p256`, plain signed hash | 2 passed |
| `p256`, real Chromium passkey | 3 passed |

Mutation check on `WebAuthnAccountSpike.sol`: the site check, the counter and the deadline were each removed in turn. A test failed each time. The file was restored and the suite passed again.

Limits:

- A fork copies mainnet state at the moment of the run. Prices, feed age and pool sizes differ on every run.
- The local test engine has the P-256 check only under newer rules than QIE runs. The contracts are compiled for Shanghai; the real P-256 contract on QIE was checked separately by direct calls on mainnet and testnet.
- The passkey comes from Chromium's virtual authenticator, not a real device.
- Nothing was sent to the real chain.
- These are experiment contracts. They have not been reviewed by anyone else.
