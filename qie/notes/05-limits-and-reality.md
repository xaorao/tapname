# Limits, gaps and what is really there

The docs describe what QIE can do. This file records what it cannot do, where the docs and the live chain disagree, and how much activity exists today. Figures were read live on 2026-11-26.

## How big the ecosystem is today

| Measure | Live figure | Source |
| --- | --- | --- |
| QIEDEX total value locked | about $25,960 | `api.dex.qie.digital/summary` |
| QIEDEX volume, last 24 hours | about $137 from 5 trades | same |
| QIEDEX volume, last 30 days | about $12,368 from 1,004 trades | same |
| QIEDEX all-time | about $137,385 from 3,564 trades | same |
| Deepest pool (WQIE/QUSDC) | about $9,118 | `/pairs` |
| Pools counted in TVL | 23 of 36; 28 are empty or dust | same |
| QUSDC in existence | about 8,883 | `totalSupply()` |
| QIELend, WQIE market | about 288,898 WQIE idle (around $46,000), 2,893 borrowed | cToken reads |
| QIELend, QUSDC market | about 4,013 idle, 2,151 borrowed | cToken reads |
| QIELend, WETH and WBNB | under 0.3 ETH and 1.3 BNB | cToken reads |
| Total QIE ever burned | 306 QIE | burn endpoint |
| Deployed contracts | 830, of which 140 verified | QIE's own site |

What this means for anything we build:

- A swap of a few hundred dollars moves the price. A product that needs deep liquidity cannot rely on QIEDEX as it stands.
- QUSDC exists in very small amounts, and people hold only about 300 of it; the rest sits in one exchange pool and the lending market. A payments product should use native QIE as its default money.
- Swapping QIE for QUSDC costs under 1% up to about $20, 2.5% at $100 and 11% at $500.
- Buying native QIE by card is not confirmed. Guardarian lists it, but its API says there are no payment options for dollars or euros to QIE. QIE Wallet's site says its fiat onboarding uses Alchemy Pay.
- QIE's public headline figures (800+ dApps, 5K+ developers, 100K+ community) are much larger than the on-chain money. Treat the on-chain numbers as the truth.
- The chain is nearly empty, so there is no congestion and fees are negligible.

## Where the docs and reality disagree

| Docs say | We found |
| --- | --- |
| 1 to 2 second finality | Blocks averaged 3.65 seconds apart |
| Use `rpc1testnet.qie.digital` (recommended) | It timed out. Only `rpc4testnet` and `rpc5testnet` answered. |
| Max supply 150,000,565 QIE | The supply endpoint reports 150,000,000 |
| Currency symbol `QIEV3` (MetaMask setup page) | The wallet guide and site use `QIE` |
| Oracle prices update every few minutes | True for six feeds. The QIE feed was 162 minutes old. |
| Oracle example calls `getPrice("BTC")` | The deployed feeds expose `latestRoundData()`. Use that. |
| ISO gateway "Phase 1 is testnet only" | Its health endpoint reports mainnet enabled |
| A "QIE ID Public API" with no key | True, but only on `sdk-live.qie.digital`. The same path on `domains.qie.digital` demands a token. |
| Whitepaper PDF at `/QIE-Whitepaper.pdf` | The link returns a web page, not a PDF |
| `github.com/qieadmin/docs` | An untouched documentation template with no QIE content |
| "Starter repos" at `github.com/qieadmin` | No starter or example repo exists there |
| Blog posts on the main site | Page shells only; the bodies are not published |
| Hackathon judging weights | The FAQ says 30/25/15/15/15. The terms page says four criteria at 25% each. |
| Hackathon prize currency | A tweet says USDT. The terms page says QIE tokens. |

## What QIE does not have

- **Privacy.** No shielded transfers, confidential tokens, stealth addresses or encrypted memos. Everything is public.
- **Gasless transactions as a ready product.** No relayer, paymaster or account-abstraction contracts, and the standard ERC-4337 EntryPoint is not deployed. Building our own is cheap and proven on a fork: about $0.00005 of gas a payment.
- **Standard helper contracts.** No Multicall3, CREATE2 deployer or Permit2 at the usual addresses.
- **A general data oracle.** Only seven price feeds. No randomness (VRF), no automation or keepers, no arbitrary API data, no proof of reserves feed.
- **An indexer or subgraph for our own contracts.** The explorer and the DEX API index QIE's own products only. We run our own indexer or read events from the RPC.
- **An agent wallet or agent payment standard.** The Wallet MCP is read-only.
- **A bridge API.** The bridge is a web app with no documented contracts or endpoints.
- **Open identity APIs.** Trust score, Sign in with QIE ID and KYC sharing need a partner account. Teams sign up for it themselves and there is a staging API.
- **QIE ID on testnet.** Name features can only be tested on mainnet.
- **Many assets.** Six official tokens. No native USDC or USDT.
- **Newer EVM features.** The chain runs Shanghai rules.
- **A usable testnet for apps.** The name registry, QUSDC and the exchange are not on testnet.
- **Staking by a contract with its own funds.** The staking contract acts only on the signing wallet.

## Risks worth knowing

- **Oracle trust.** Prices are pushed by QIE's own updaters. A contract that moves money on a price should check freshness and bounds, and should expect one operator, not a decentralised network.
- **Address collisions.** The same address is WETH on QIE and wrapped QIE on Ethereum. Always pair an address with its chain ID.
- **Old chain IDs.** 5656 and 9731 still circulate on third-party lists.
- **QUSDC backing.** It is bridged USDC wrapped again, not Circle-issued. Its value depends on the bridge and the vault.
- **Lending SDK quirks.** `getTotals()` mixes decimals, and its WETH address differs from the official list.
- **Roadmap dependence.** Several things QIE talks about most (trust bonds, screening, agent jobs) are not live.
- **Unbonding.** Staked QIE takes 12 to 14 days to unlock.

## Things QIE rewards in a build

From the hackathon page and QIE's own posts:

- A product live on mainnet with real users, not a demo.
- Use of several QIE pieces together: QIE Wallet, QIE ID, QUSDC, QIEDEX, the oracles.
- Open-source contracts, a public app, a public repo, a demo video, documentation and a team presentation.
- Being able to explain the architecture to judges.
