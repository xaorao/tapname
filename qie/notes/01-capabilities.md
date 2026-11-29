# What QIE lets us do

Each line is one capability, with its status and the block that provides it. Details and code for every block are in `03-building-blocks.md`.

Status labels: LIVE (tested), LIVE (docs), PLANNED, NOT VERIFIED. See `00-README.md`.

## Money: send, receive, hold

| We can | Status | How |
| --- | --- | --- |
| Send and receive the native coin QIE between any two addresses | LIVE (tested) | Standard EVM transfer on chain 1990 |
| Send to a readable name (`yourname.qie`) instead of a `0x` address | LIVE (tested) | Resolve the name with QIE ID, then send |
| Hold and send a dollar stablecoin (QUSDC, 6 decimals) | LIVE (tested) | ERC-20 at `0x3F43…5DA5` |
| Mint QUSDC from wrapped USDC and burn it back, 1:1 | LIVE (docs) | QUSDC vault + `qusdc-sdk` |
| Create our own token, NFT or multi-token | LIVE (docs) | Deploy ERC-20, ERC-721 or ERC-1155 |
| Pay very small amounts cheaply | LIVE (tested) | A plain transfer cost about 0.000024 QIE; base fee was 1 gwei |
| Take a payment or a signed login on a website | LIVE (docs) | QIE Wallet injected provider (EIP-1193, EIP-6963) |
| Turn a bank payment file (ISO 20022 pain.001) into unsigned QIE or QUSDC transactions plus settlement records | LIVE (tested: the service answers) | ISO 20022 gateway |
| Hold funds under several signers | LIVE (tested: the app loads) | Safe multisig at safe.qie.digital |
| Lock tokens on a vesting schedule with clawback | LIVE (tested: the contract answers) | Vesting precompile `0x…0803` |
| Send money in an encrypted or private way | **Not available** | Nothing in the docs, source or site offers private or shielded transfers. Every transfer is public. |
| Pay gas for the user | Build it ourselves | QIE ships no relayer or paymaster. Our own works: a relayer sent a passkey-signed payment on a mainnet fork for about $0.00005 of gas. See `../../experiments/README.md`. |

## Identity and trust

| We can | Status | How |
| --- | --- | --- |
| Turn `name.qie` into an address | LIVE (tested) | Public API, Wallet MCP, or on-chain: the Zone registry `0x9aab…7bdc` for the owner, the metadata contracts for stored records |
| Turn an address into its `.qie` names | LIVE (tested) | Public API reverse lookup |
| Read the Bitcoin, Solana and Tron addresses stored on a paid name | LIVE (tested for Bitcoin) | On-chain `resolveMetadata(name, key)` |
| Tell free names from paid names | LIVE (tested) | Public API returns `domainType` |
| Let users sign in with their wallet (message or typed-data signature) | LIVE (docs) | `personal_sign`, EIP-712 through QIE Wallet |
| Use "Sign in with QIE ID" in our app | NOT VERIFIED | Advertised as live; the developer docs sit behind a partner-portal login |
| Read a user's 0 to 100 trust score | NOT VERIFIED | Shown inside the QIE ID app; no public endpoint or contract found |
| Reuse a user's KYC from QIE ("Verify with QIE ID") | NOT VERIFIED | Needs a partner account |
| Earn 30% of each QIE ID sold through our app | LIVE (docs) | Front-end "Get your QIE ID" widget, paid on-chain |
| Lock QIE behind an identity as a bond | PLANNED | Trust bonds |
| Screen a counterparty for sanctions | PLANNED | QIE ID screening |
| Link a website domain to a `.qie` name | PLANNED | QIE ID |

## Trading and prices

| We can | Status | How |
| --- | --- | --- |
| Read on-chain prices for BTC, ETH, XRP, SOL, BNB, QIE and gold (XAUt) | LIVE (tested) | QIE Oracle, Chainlink-compatible `latestRoundData()` |
| Read past prices by round | LIVE (docs) | `getRoundData(roundId)` |
| Get a swap quote between any two listed tokens | LIVE (tested) | QIEDEX API `/quote` |
| Get a ready-to-sign swap transaction (the API never signs) | LIVE (tested) | QIEDEX API `/swap` |
| Swap from our own contract | LIVE (docs) | QIEDEX router, a Uniswap V2 fork |
| Create a trading pool for our own token | LIVE (docs) | QIEDEX factory |
| Read pairs, trades, candles, TVL and volume | LIVE (tested) | QIEDEX API |
| Check whether a token is official, a launch token or unverified | LIVE (tested) | QIEDEX API `/tokens/status/{address}` |

## Lending and yield

| We can | Status | How |
| --- | --- | --- |
| Supply WQIE, QUSDC, WETH or WBNB and earn interest | LIVE (tested: markets hold funds) | QIELend, a Compound V2 fork, plus `qie-lend-sdk` |
| Borrow against that collateral | LIVE (docs) | Same |
| Read a user's positions and health | LIVE (docs) | `sdk.getPortfolio(address)` |
| Stake QIE with a validator from a wallet, directly or through a contract the wallet has approved | LIVE (tested: the contract answers) | Staking precompile `0x…0800`. It always uses the signing wallet's funds; a contract cannot stake a balance of its own (read in the chain source). |
| Claim staking rewards from a contract | LIVE (tested: the contract answers) | Distribution precompile `0x…0801` |
| Build a liquid-staking or auto-compounding product | Not as a simple pool | The staking contract acts on the signer's funds, so a contract cannot pool and stake other people's money. |

## Cross-chain

| We can | Status | How |
| --- | --- | --- |
| Move QIE to Ethereum and BNB Chain as wrapped QIE | LIVE (docs) | bridge.qie.digital |
| Use bridged USDC, USDT, ETH and BNB on QIE | LIVE (tested: tokens exist) | Wrapped tokens on QIE |
| Send tokens over IBC to Cosmos chains from Solidity | LIVE (tested: the contract answers) | ICS20 precompile `0x…0802` |
| Convert an EVM address to its `qie1…` Cosmos form | LIVE (tested) | Bech32 precompile `0x…0400` |
| Use wrapped QIE on Base | PLANNED | |

## Governance

| We can | Status | How |
| --- | --- | --- |
| Vote on chain proposals from a contract and read tallies | LIVE (tested: tally read works) | Governance precompile `0x…0805` |
| Submit a proposal | LIVE (docs) | `qied` CLI, 10,000 QIE deposit |

## AI agents

| We can | Status | How |
| --- | --- | --- |
| Give an AI assistant read access to balances, names, tokens and transaction status | LIVE (docs) | Wallet MCP at `https://mcp.qie.digital/mcp`, no key |
| Let an agent hold a wallet, sign and pay on its own | Build it ourselves | The MCP is read-only by design. No agent wallet, spending-limit or agent-payment contract exists on QIE. |
| Let agents take paid jobs with escrow | PLANNED | OctopusWork, QIE's own product |

## Developer basics

| We can | Status | How |
| --- | --- | --- |
| Deploy with Hardhat, Foundry, Remix or Truffle | LIVE (docs) | Point the RPC at QIE |
| Verify contract source on the explorer | LIVE (docs) | mainnet.qie.digital |
| Test for free | LIVE (tested, with a caveat) | Testnet chain 1983; faucet gives 2 test QIE a day. Only 2 of the 6 listed testnet RPCs answered. |
| Read total supply and burn figures | LIVE (tested) | `mainnet.qie.digital/api/burn-supply` |
| Verify a passkey (P-256) signature on-chain | LIVE (tested) | P-256 precompile `0x…0100`. A valid signature returned 1, a tampered one returned empty. This makes passkey and Face ID style signing checkable in a contract. |
