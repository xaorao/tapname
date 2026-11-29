# Experiments

Tests that settle the open questions in `PRD.md` before the real build. Experiment code only; none of it is product code.

Everything here ran against a **fork of QIE mainnet** (real contracts, real balances, real prices, copied locally) or as **read-only calls** to mainnet. Nothing was sent to the real chain and no money was spent.

Run them:

```sh
cd experiments/fork
forge test -vv                                   # checkout tests, Shanghai rules as on QIE
FOUNDRY_PROFILE=p256 forge test -vv --match-test passkey   # passkey tests (plain signed hash)
FOUNDRY_PROFILE=p256 forge test -vv --match-contract WebAuthnForkTest   # a real Chromium passkey; needs Python Playwright
```

## Results

| # | Question | Answer | Label |
| --- | --- | --- | --- |
| 1 | Can one contract pay a `.qie` name and pay the owner in the same transaction, with a receipt? | Yes, in QUSDC, in native QIE, and in QIE swapped to QUSDC. Nothing stays in the contract. | VERIFIED on a mainnet fork |
| 2 | Can a real browser passkey control an account, pay a `.qie` name, and have someone else pay the gas? | Yes. Chromium made a passkey and signed a WebAuthn assertion; a relayer submitted it; the name's owner was paid in that transaction and the receipt belongs to the passkey account. Replay, a changed amount, a passkey bound to another site and an expired request were all refused. Three safeguards were broken on purpose and a test caught each one. | VERIFIED on a mainnet fork with Chromium's virtual authenticator. Not yet done with a real phone or a real fingerprint. |
| 3 | Does the P-256 check exist on the real chain? | Yes on mainnet and on testnet. A valid signature returns 1. | VERIFIED by direct calls |
| 4 | What does gas cost us if we pay it? | About $0.00005 per payment. One million payments cost about $60. | VERIFIED gas on fork; price read live |
| 5 | How does a swap inside checkout behave at real sizes? | Fine up to about $20. Costs 2.5% at $100 and 11% at $500. | VERIFIED from the live quote API |
| 6 | Is there a card on-ramp for QIE? | Not one we can confirm. Guardarian lists native QIE, but its own API answers "has no payment options" for dollars or euros to QIE, and the listing shows no payment methods. QIE Wallet's site says its fiat onboarding is Alchemy Pay; whether that sells QIE directly was not confirmed. | NOT AVAILABLE as far as checked. Six providers' public lists or live flows were read: Guardarian (listed, no payment options), MoonPay, Mercuryo, Ramp and ChangeNOW (QIE absent), and Alchemy Pay, whose page was opened and asked for QIE and answered with USDT on Tron instead. Not checked: Transak, Banxa, Simplex, Onramper (their lists need keys). |
| 7 | Can a contract stake its own funds through the built-in staking contract? | No. Staking always uses the signing wallet's funds, and a contract caller needs an on-chain approval from that wallet. | VERIFIED by reading the chain source |
| 8 | What is the QUSDC vault, and what can the issuer do? | Vault `0xdc20F1FEe9e03184ddABcce96f01e3C570e43D45` takes wrapped USDC `0xA6d5BadE588699aD37dc29110aca0852575e26cb`. Only the vault role can mint or burn, and the vault only burns the caller's own. An admin can grant the role to another address. | VERIFIED from verified source and `hasRole` |
| 9 | Who holds QUSDC? | 118 addresses. Of 8,883 in existence, 4,554 sit in one exchange pool and 4,013 in the lending market. People hold about 300. | VERIFIED from the explorer |
| 10 | How do names resolve inside a contract? | Through the Zone registry `0x9aab56e7727af53A3131985BFB16d845319b7bdc`: `domainExistsByName(label, "qie")` and `domainOwnerByName(label, "qie")`. Lower-case label only; an upper-case label is "not found". | VERIFIED on mainnet and on the fork |
| 11 | Which EVM version does QIE run? | Shanghai. Newer opcodes from Cancun are rejected. Compile with `evm_version = "shanghai"`. | REPORTED by a rival entry's mainnet probe; our Shanghai build ran on the fork |
| 13 | Can a `.qie` name be owned by a contract account such as a passkey account? | Yes. Names are ordinary transferable tokens (ERC-721); 13,840 exist. On the fork a name was moved to a contract account, resolved to it, and a payment to the name paid that account. The registry's own "transfer by name" uses the safe form, so the account needs the standard receiver hook. | VERIFIED on a mainnet fork |
| 14 | Can we create names ourselves? | No. Recent names were all created by QIE's own service calling the registry with no payment on-chain. Buying a name goes through QIE's app or its partner programme. | VERIFIED by reading recent registrations on the explorer |
| 15 | How does the QIE Pass partner API work? | Requests are signed with HMAC-SHA256 over the public key plus a timestamp. A partner creates a verification request for a wallet, a QIE Pass ID or a `.qie` name, the user approves it in QIE Wallet, and the partner claims the result. A rival that has integrated it says it is still waiting for its keys. | REPORTED from two rivals' code; we have no keys |
| 16 | Does the standard audited passkey wallet stack run on QIE? | Yes against QIE state. The EntryPoint, the Coinbase wallet and its factory, using the exact code deployed on Ethereum, created a wallet and paid a real name in one operation: 574,120 gas. Details in `research/passkey-wallets/README.md`. | VERIFIED on a fork with the contracts placed, not deployed. Deployment to the real chain not done. |
| 17 | Can a card buy anything a `.qie` name can receive? | Alchemy Pay sells USDT on Tron by card (its quote: $15 minimum, about 3.5% in fees on $100), and a paid `.qie` name can store a Tron address. So a card can reach a creator, outside our checkout and with no receipt on QIE. | OBSERVED in Alchemy Pay's live quote; not paid end to end |
| 12 | Is testnet usable for this product? | Barely. The name registry, QUSDC and the exchange router do not exist on testnet. The mainnet fork is the right test bed. | VERIFIED |

## Gas measured on the fork

| Action | Gas | Cost at 1.125 gwei and $0.17 per QIE |
| --- | --- | --- |
| Pay a name in native QIE, with receipt | 254,478 | $0.00005 |
| Pay a name in QUSDC, with receipt | 277,018 | $0.00005 |
| Pay a QUSDC price with QIE (swap inside) | 440,441 | $0.00008 |
| Passkey-signed payment sent by a relayer, plain hash | 285,090 | $0.00005 |
| Real WebAuthn passkey payment sent by a relayer | 290,194 | $0.00005 |
| P-256 check alone, estimated on mainnet | 27,010 including the base cost | $0.000005 |

Most of the gas is writing the receipt to storage. A receipt kept as an event only would be cheaper; a stored receipt is what lets other contracts check it.

## Swap cost by size (QIE to QUSDC, live quotes)

| QUSDC wanted | Price impact | Total cost |
| --- | --- | --- |
| $0.50 | 0.01% | 0.31% |
| $1 | 0.02% | 0.32% |
| $5 | 0.11% | 0.41% |
| $20 | 0.44% | 0.74% |
| $50 | 1.10% | 1.39% |
| $100 | 2.20% | 2.49% |
| $250 | 5.49% | 5.77% |
| $500 | 10.98% | 11.25% |
| $1,000 | 21.96% | 22.19% |

Raw data: `swap-sizes.json`.

## What these results change

1. **Gas is not a problem.** We can pay it for every user. The relayer needs an allow-list of what it will pay for and a rate limit, nothing more.
2. **Paying with a passkey is real on QIE**, in the exact format browsers produce, and no other entry in the hackathon uses it. The verification uses the Solady library's WebAuthn code on top of the chain's P-256 contract; nothing was hand-written for the cryptography.
3. **QIE, not QUSDC, is the money people can actually get.** It is on eight exchanges. A direct card purchase is not confirmed. QUSDC barely exists outside two pools. Prices should be shown in dollars and paid in QIE by default, with QUSDC as an option.
4. **Swap only small amounts.** Above about $20 the payer should pay in the token the owner wants, with no swap. Checkout must enforce a cap.
5. **Staking earnings cannot be automatic.** A user can stake their own QIE from the app; our contracts cannot stake on anyone's behalf without that user's on-chain approval, and a passkey account cannot stake at all.
6. **Testing happens on a mainnet fork.** Testnet lacks the pieces we use.
7. **A newcomer with no crypto has no confirmed way to buy QIE by card inside our flow.** This is now the largest open risk. The ways in that do work: a transfer from an exchange, a claim link funded by someone else, and paying on another chain to the address the name stores for it.
8. **A passkey account can hold a `.qie` name.** The account must include the standard token receiver hook.

## Still not done

- The same passkey flow on a real phone with a real face or fingerprint, and on Safari and Firefox.
- More than one passkey per account.
- Recovery for a lost passkey.
- A real transaction on mainnet. All of the above is fork and read-only evidence.
- A card path that really delivers QIE: Alchemy Pay's flow opened and tried; other providers checked.
- The QIE Pass partner sandbox. A rival entry uses `https://did-stapi.qie.digital/api/v1` with keys from self sign-up; we have not signed up.
