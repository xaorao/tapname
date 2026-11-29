# QIE building blocks

One section per product: what it does, how we call it, and what to watch for. Addresses are QIE mainnet (chain 1990) unless stated.

---

## 1. QIE ID (names, identity, trust)

QIE's lead product. It is an application on the chain, not part of the chain.

**What it gives**

- A readable name, `yourname.qie`, that points to an address.
- Paid names can also store Bitcoin, Solana and Tron addresses. Free names store the EVM address only.
- A 0 to 100 trust score per ID, built from on-chain history and verifications.
- "Sign in with QIE ID" and reusable KYC at partner apps.
- QIE ID is on mainnet only. It does not exist on testnet.

**Pricing**: a free tier, then one-off fees of $5 (random ID), $15 (pick your own, linked to all supported networks) and $100 (trending), paid in QIE. Paying in USDT costs $6, $18 and $120.

**Way 1: public API (simplest, tested)**

```
GET https://sdk-live.qie.digital/api/v1/domains/public/lookup/anish.qie
→ {"status":"SUCCESS","data":{"owner":"0xE63A…C92f","domainName":"anish.qie","domainType":"paid"}}

GET https://sdk-live.qie.digital/api/v1/domains/public/resolution/0xe63a…c92f
→ {"status":"SUCCESS","data":{"address":"0x…","totalDomains":76,"domains":[{"domainName":"…","domainType":"paid"}]}}
```

- No API key, CORS open, 30 requests per minute per IP.
- An unknown name returns HTTP 404 with `"Domain not found or not registered"`.
- Other paths on the same host need an API key.

**Way 2: on-chain (works from a contract or any RPC client, tested)**

```solidity
function resolveMetadata(string domain, string key) view returns (string)
// selector 0xb1a84f20
```

| Contract | Address |
| --- | --- |
| Metadata, free names | `0x8777d01d509D0eA71FB38F88F79867da558d5018` |
| Metadata, paid names | `0xCFBcBCA93c607590b211c81C7DBcdbd7eD6CC6ED` |
| Default resolver (reverse) | `0x76ec8ed377cC0d36D1B48027ac7892Ec6799171E` |

- Keys: `evm` (and legacy `qie`), `solana`, `bitcoin`, `tron`.
- Query both metadata contracts and take the first non-empty value, free contract first.
- The value comes back as a string. Empty string or the zero address means "not set".
- The paid contract reverts with `Metadata:domain expired` for names it does not hold. Treat a revert as "not found", not as an error.
- Names must be lowercase and match `^[a-z0-9-]+\.qie$`. Lookups are case-sensitive.
- Tested: `anish.qie` returned its EVM address and a Bitcoin address from the paid contract.

**Way 2b: the Zone registry (best for use inside our own contracts, tested)**

```solidity
// Zone, mainnet: 0x9aab56e7727af53A3131985BFB16d845319b7bdc
function domainExistsByName(string name, string tld) view returns (bool);
function domainOwnerByName(string name, string tld) view returns (address);
```

- Pass the lower-case label and the tld separately: `("anish", "qie")`. An upper-case label, or a label with `.qie` on it, is "not found".
- `domainOwnerByName` reverts for a name that does not exist, so call `domainExistsByName` first.
- Tested on mainnet and on a fork: `anish` returns its owner; a made-up name returns false.
- The owner can change. A contract that pays a name should take the expected owner from the caller and revert on a mismatch.
- Names are ordinary transferable tokens (ERC-721, enumerable). 13,840 existed on 2026-11-27. The token id is `keccak256(abi.encodePacked("qie", label))`.
- A contract can own a name. `transferFrom` works for any receiver; the registry's `transferDomainByName` uses the safe form and needs the receiver hook.
- Names are created only by QIE's own service, which calls the registry directly. We cannot create one ourselves.

**Way 3: MetaMask Snap**: `@qie-blockchain/qie-id-snap` makes MetaMask resolve `.qie` names in its send screen. Source in `repos/qie-blockchain/qie-id-snap`.

**Needs a partner account, which teams create themselves**: Sign in with QIE ID, Verify with QIE ID (KYC sharing) and trust-score reads. Two hackathon entries already use the partner API: staging at `https://did-stapi.qie.digital/api/v1`, production at `https://pass-api.qie.digital`, requests signed with HMAC-SHA256. We have not signed up or called it. The docs at `getpass.qie.digital/dashboard/docs` sit behind that sign-up. Partners can also resell QIE IDs through a front-end widget for 30% of each sale.

**Not live**: trust bonds, sanctions and counterparty screening, Travel Rule wallet proof, Web2 domain linking, passkey sign-in.

---

## 2. QIE Wallet

A self-custody wallet: Chrome extension, iOS and Android. It holds EVM, Bitcoin and Solana accounts, but only the EVM side is exposed to websites.

**Connecting a website (no API key, no registration)**

- Detect with EIP-6963: `rdns` is `me.qiewallet`, name `QIE Wallet`.
- `window.qie` is always QIE Wallet. `window.ethereum` is QIE Wallet only if no other wallet took it first.
- Connect with `eth_requestAccounts`. Check silently with `eth_accounts`.
- Works with ethers v6, viem and wagmi (`injected()` connector picks it up).

**What a site can ask it to do**

- Send QIE and tokens, call contracts.
- Sign a message (`personal_sign`) and typed data (`eth_signTypedData_v4`), which covers logins, permits and off-chain orders.
- Switch or add a network, add a token to the asset list (`wallet_watchAsset`), change or revoke account access.

**Traps the docs call out**

- The wallet reports `isMetaMask = true`. Tell it apart by `rdns` or `window.qie`.
- It returns the chain ID as lowercase `0x7c6`. Compare chain IDs as numbers.
- It never emits `disconnect`. A disconnect arrives as `accountsChanged` with an empty list.
- Testnet is hidden until the user turns on the testnet toggle in settings. Until then, switching to chain 1983 fails with error 4902.
- A non-empty `eth_accounts` means connected, not unlocked.
- Pages opened from `file://` get no provider.

Full guide: `../docs/pages/qie-wallet-integration-guide-for-websites.md`.

---

## 3. QUSDC (stablecoin)

- ERC-20 at `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5`, 6 decimals.
- QIE's own site describes it as USDC bridged to QIE. It is not issued by Circle and is not native USDC. Reserves are published at `reserves.qie.digital`.
- Minted 1:1 by depositing wrapped USDC into a vault, burned 1:1 to get it back.

**SDK** (`repos/qieadmin/qusdc-sdk`, ethers v6, install with `npm install git+https://github.com/qieadmin/qusdc-sdk.git`):

```js
const sdk = new QUSDCSdk({ signer, vaultAddress, wusdcAddress });
await sdk.mint("10");   // approves the exact amount, then depositAndMint
await sdk.burn("5");    // burnAndWithdraw
```

- Vault: `0xdc20F1FEe9e03184ddABcce96f01e3C570e43D45` (verified source, named `QUSDVault`). It takes wrapped USDC at `0xA6d5BadE588699aD37dc29110aca0852575e26cb`. Found from the token's role events and confirmed with `hasRole`.
- Only the vault role can mint or burn QUSDC, and the vault burns only the caller's own. The token's admin can grant that role to another address, which could then burn from any holder.
- 118 addresses hold QUSDC. Of about 8,883 in existence, 4,554 sit in one exchange pool and 4,013 in the lending market.
- Live total supply: about 8,883 QUSDC. See `05-limits-and-reality.md`.

---

## 4. QIEDEX (swaps)

A Uniswap V2 style exchange. 0.3% fee per hop, paid to liquidity providers.

| | Address |
| --- | --- |
| Factory | `0x8E23128a5511223bE6c0d64106e2D4508C08398C` |
| Router | `0x08cd2e72e156D8563B4351eb4065C262A9f553Ef` |

**API**: `https://api.dex.qie.digital`, spec at `/openapi.json` (saved in `../site/apis/dex-openapi.json`). No key. 120 requests per minute per IP, 60 for quote and swap.

| Endpoint | Gives |
| --- | --- |
| `/quote?tokenIn=&tokenOut=&amountInDecimal=` | Price, output, minimum output, price impact, route, warnings |
| `/swap?…&recipient=` | The same quote plus an unsigned router transaction and, if needed, an approval transaction. The API never signs or sends. |
| `/pairs`, `/pairs/{address}`, `/tokens`, `/tokens/{address}` | Pools, reserves, prices, liquidity |
| `/trades`, `/candles` | Recent swaps and OHLCV |
| `/summary` | TVL and volume |
| `/tokens/verified`, `/tokens/status/{address}`, `/swap/tokens`, `/swap/sources` | Official token list, token status, routable tokens, routing policy |
| `/coingecko/*`, `/cmc/*`, `/dexscreener/*` | Feeds in the formats those sites expect |

- Native QIE is written as `0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`.
- Routes use up to 3 hops.
- The API warns on price impact above 3% and flags pools under $1,000 of liquidity.
- Tested: quoting 10 QIE to QUSDC returned 1.579 QUSDC, and `/swap` returned a ready transaction to the router.

---

## 5. QIELend (lending)

A Compound-style money market (cTokens and a comptroller).

| Market | cToken | Underlying | Decimals |
| --- | --- | --- | --- |
| WQIE | `0x25A9bD97C90161A622a75A4Fd87ea0e7507324CA` | `0x0087904D95BEe9E5F24dc8852804b547981A9139` | 18 |
| QUSDC | `0x3EcD3b3fa22Cc251301BA78F4Ba014f78B6FE542` | `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5` | 6 |
| WETH | `0x0b8F865dd5E822323F3B45554bdbC8De3715dA60` | `0x95322ccB3fb8dDefD210805EE18662762a0bc4A2` | 18 |
| WBNB | `0xD072cDDc4e8A15EE532F7fB7AC583a3715b5261f` | `0x9e02ba5dE6d26D5Ca5688Ed3999C6bcF4F3e966E` | 18 |

Comptroller: `0x69a31E3D361C69B37463aa67Ef93067dC760fBD4`.

**SDK** (`repos/qieadmin/qie-lend-sdk`, CommonJS, ethers v6, install with `npm install github:qieadmin/qie-lend-sdk`):

```js
const sdk = new LendingSDK({ provider, signer, config });
await sdk.supply({ market: "QUSDC", amount: 1_000_000n });
await sdk.borrow({ market: "WETH", amount: 100000000000000000n });
await sdk.repay({ … });  await sdk.withdraw({ … });
await sdk.getPortfolio(address);   // { supplied, borrowed, health }
await sdk.getTotals();
```

- Amounts must be BigInt in the token's smallest unit.
- Each action simulates first, then estimates gas, then sends.
- `borrow` calls `enterMarkets` for you.
- `health` is the account's spare liquidity from the comptroller, or 0 if it is in shortfall.
- `getTotals()` adds raw numbers across markets with different decimals, so its total is not a usable figure. Read each market on its own.
- The WETH address in this SDK (`0x9532…c4A2`) differs from the WETH on the official token list (`0xAC8d…6728`). NOT VERIFIED which one the lending market really uses.

---

## 6. QIE Oracle (prices)

Seven on-chain price feeds that follow the Chainlink `AggregatorV3Interface`, so any Chainlink-style consumer works unchanged.

| Asset | Feed address | Live read (2026-11-26) |
| --- | --- | --- |
| BTC | `0x9E596d809a20A272c788726f592c0d1629755440` | answered, updated 7 min earlier |
| ETH | `0x4bb7012Fbc79fE4Ae9B664228977b442b385500d` | answered, 5 min |
| XRP | `0x804582B1f8Fea73919e7c737115009f668f97528` | answered, 6 min |
| SOL | `0xe86999c8e6C8eeF71bebd35286bCa674E0AD7b21` | answered, 3 min |
| BNB | `0x775A56117Fdb8b31877E75Ceeb68C96765b031e6` | answered, 6 min |
| XAUt (gold) | `0x9aD0199a67588ee293187d26bA1BE61cb07A214c` | answered, 6 min |
| QIE | `0x3Bc617cF3A4Bb77003e4c556B87b13D556903D17` | answered, but 162 min old |

- All feeds use 8 decimals and quote in USD.
- Call `latestRoundData()` for the newest price and `getRoundData(roundId)` for history.
- Reading from outside a transaction is free.
- Updates come every few minutes, not every block. Always check `updatedAt`. The QIE feed was almost three hours stale when read, so a freshness check is not optional.
- Prices are pushed by QIE's own authorised updaters from exchange data. This is one operator, not an independent oracle network.
- New assets can be requested from QIE. Stocks, commodities and FX are described as future scope.
- For tests, deploy a mock with the same interface and call `updateAnswer(int256)`.

---

## 7. Wrapped tokens and the bridge

| Token on QIE | Address | Decimals |
| --- | --- | --- |
| WQIE | `0x0087904D95BEe9E5F24dc8852804b547981A9139` | 18 |
| QUSDC | `0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5` | 6 |
| wUSDC.eth | `0x0e93FAcc0a2cfD418403f3AD3EEfB5C8b2dfAec7` | 6 |
| wUSDT.eth | `0xCB7bBC584475dce754a918ccD92FF6E0211f3CEE` | 6 |
| WETH | `0xAC8d365ECc9074a679f75B3E6b2bbF303e466728` | 18 |
| WBNB | `0x9e02ba5dE6d26D5Ca5688Ed3999C6bcF4F3e966E` | 18 |

- These six are the whole official verified list.
- The same address can be a different token on another chain. `0xAC8d…6728` is WETH on QIE and wrapped QIE on Ethereum.
- Wrapped QIE elsewhere: Ethereum `0xAC8d365ECc9074a679f75B3E6b2bbF303e466728`, BNB Chain `0x775AcF0Fae2B97789eA58e775789925ADE06b867`.
- Official bridge: `https://bridge.qie.digital`. No bridge API or contract docs were found; it is a web app.
- QIE also reaches Cosmos over IBC and is listed on Osmosis.

---

## 8. Safe multisig

The official Safe app runs on mainnet at `https://safe.qie.digital` and on testnet at `https://safe-testnet.qie.digital`. It gives shared-custody treasuries with several signers. Safe contract addresses on QIE are NOT VERIFIED; read them from the app.

---

## 9. ISO 20022 gateway (bank messages)

`https://api.iso.qie.digital`, version 0.2.0, spec in `../site/apis/iso-openapi.json`.

- Takes a `pain.001` file (the standard bank payment-instruction format).
- Returns unsigned QIE or QUSDC transactions and exact settlement records. It does not sign.
- Can produce a `camt.054`-style report and link a broadcast transaction hash back to the instruction.
- Resolves QIE IDs inside instructions.

| Endpoint | Purpose |
| --- | --- |
| `POST /v1/pain.001/parse` | Validate and preview a file |
| `POST /v1/pain.001/prepare` | Build unsigned transactions and settlement records |
| `GET /v1/instructions/{id}` and `/settlement`, `/report` | Read an instruction, its settlement record, its report |
| `POST /v1/instructions/{id}/broadcast` | Attach a transaction hash |
| `GET /v1/transactions/{txHash}` | Payment view for a transaction |

QIE's own wording: this is not ISO 20022 certification, bank acceptance or SWIFT membership. The spec text says "Phase 1 is testnet only" while the health endpoint reports mainnet enabled; the two disagree. The health check also shows the official XSD schemas are not loaded, so validation is structural only.

---

## 10. Wallet MCP (for AI tools)

`https://mcp.qie.digital/mcp`, Streamable HTTP, no sign-in. Registry name `digital.qie/wallet`.

Add to Claude Code: `claude mcp add --transport http qie-wallet https://mcp.qie.digital/mcp`

| Tool | Does |
| --- | --- |
| `qie_get_balances` | QIE and token balances for an address or a `.qie` name |
| `qie_get_tx_status` | Pending, success, failed or not found, with block and explorer link |
| `qie_list_tokens` | Tokens on the network, up to 50 |
| `qie_get_network_info` | Chain ID, RPCs, explorer, currency |
| `qie_resolve_name` | `.qie` name to address, plus other-chain addresses when available |
| `qie_reverse_lookup` | Address to `.qie` name |

Read-only by design. It holds no keys and has no transfer, prepare or sign tool. It refuses price and investment questions. Name tools work on mainnet only.

---

## 11. Other things on the chain

- **Supply and burn data**: `https://mainnet.qie.digital/api/burn-supply` and `/api/burn-stats`.
- **Games**: QIE Doodle, QIE Lottery, Pawsome. No developer docs found.
- **Coming from QIE itself**: OctopusWork (AI agents take paid jobs with escrow), Bondfire (launch a product with an escrowed bond), a small gas grant for new wallets.
- **Community projects listed by QIE**: QIE Yap (reputation), DevStation (AI developer tools), FAIM (fans and celebrities), Enoobs (gamer identity), QBots (trading bot), Galaxi Invest (stock screener).
- **Buying QIE**: listed on MEXC, XT, BingX, Biconomy, LBank, WEEX, CoinStore and BiFinance. On-ramps include Alchemy Pay and Guardarian.
