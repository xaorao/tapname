# Sources and coverage

What these notes are based on, so the next reader knows how far to trust each part. Reading and live checks were done on 2026-11-25 and 2026-11-26.

## Read in full

| Source | Local copy |
| --- | --- |
| docs.qie.digital: what QIE is, key features, getting started, networks, faucet, governance model and guide, tokenomics (4 pages), developer docs, deployment, core concepts, oracle (introduction, assets, integration, security, contracts, query examples, edge cases, FAQ), wallet integration guide | `../docs/llms-full.txt`, `../docs/pages/` |
| QUSDC SDK: README and all source | `../repos/qieadmin/qusdc-sdk/` |
| QIELend SDK: README, config, actions, read functions, utilities, server | `../repos/qieadmin/qie-lend-sdk/` |
| Wallet MCP listing and the MCP site's home, developers and contracts pages | `../repos/qieadmin/qie-wallet-mcp-listing/`, `../site/apis/mcp-*.txt` |
| QIE ID snap: README, project notes, config, contracts, networks, resolver | `../repos/qie-blockchain/qie-id-snap/` |
| Main site: home, QIE ID, products, ecosystem, developers, FAQ, roadmap, hackathon, QUSDC, WQIE, bridges, buy, wallet, tokenomics, games, about, faucet, institutional, whitepaper page | `../site/www.qie.digital/text/` |
| Hackathon site: home, terms, FAQ answers taken from the page code | `../site/hackathon.qie.digital/` |
| QIEDEX API spec and root | `../site/apis/dex-openapi.json`, `dex-root.txt` |
| ISO 20022 gateway spec and health | `../site/apis/iso-openapi.json`, `iso-root.html` |
| QIE's last 30 posts on X and 30 search results | not saved |

## Skimmed, not read line by line

- Validator and delegator pages of the docs (about 1,500 lines): key numbers and commands were pulled out; the step-by-step node setup was not studied.
- Oracle "getting started", "developer guide" and "use cases" pages: they repeat the integration page.
- Chain source `QIE-Blockchain`: only `go.mod`, the module list and the precompile interfaces. The Go code was not read.
- QIE ID snap `implementation-plan.md`: the contract and resolution sections only.
- QIE ID web app bundle: searched for hosts and paths only.

## Tested live on mainnet

- All five mainnet RPCs and all six testnet RPCs: chain ID and block number.
- Gas price, base fee, block gas limit, average block time.
- `latestRoundData()` and `decimals()` on all seven oracle feeds.
- `resolveMetadata` on both QIE ID contracts for a real name, an expired name and a made-up name, with three keys.
- QIE ID public API: forward lookup, reverse lookup, unknown name, rate-limit headers.
- QIEDEX API: health, summary, pairs, verified tokens, sources, a quote and a swap build.
- QIELend: cash and borrows on all four markets.
- QUSDC and WQIE total supply.
- Precompiles: read calls on bech32, bank, staking, distribution, ICS20, vesting and governance; P-256 with a freshly generated valid signature and a tampered copy.
- Presence of Multicall3, the CREATE2 deployer, Permit2 and the ERC-4337 EntryPoints.
- Supply and burn endpoints.

## Not tested

- Any transaction that changes state: no transfer, deploy, swap, supply, borrow, delegate, vote or IBC send was sent.
- Anything on testnet beyond RPC reachability. The faucet was not used.
- The Wallet MCP tools themselves. The listing and tool descriptions were read; the server was not called.
- The ISO gateway's parse and prepare endpoints.
- QIE Wallet in a browser: none of the wallet guide's behaviour was reproduced.
- The bridge, Safe, QIELend and QIEDEX web apps beyond confirming they load.
- Contract verification on the explorer.
- The 30,000 TPS claim.

## Not read or not reachable

- QIE ID partner docs (`getpass.qie.digital/dashboard/docs`): behind a login.
- The QIE ID, QIELend and QIEDEX apps: they render in the browser, so the saved pages are empty shells.
- The whitepaper: the published link returns a web page instead of the PDF.
- QIE's Medium articles and YouTube videos.
- The 39 wallet-site pages (saved in `../site/qiewallet.me/`, mostly blog posts).
- The nine forked repos (chain lists, icon sets, registries): they are other projects' code with QIE added as an entry.
- Discord and Telegram.
- The three QIE AI guides hosted on x.ai, including the "Hackathon Builder".

## Open questions to settle before building on a block

1. ANSWERED: the QUSDC vault is `0xdc20F1FEe9e03184ddABcce96f01e3C570e43D45` and takes `0xA6d5BadE588699aD37dc29110aca0852575e26cb`.
2. Which WETH does QIELend use: the SDK's address or the official list's?
3. How does an app get "Sign in with QIE ID" and trust-score access, and how long does partner approval take?
4. What are the Safe contract addresses on QIE?
5. Which judging weights and which prize currency apply to the hackathon?
6. What format and length does the live demo take?
7. PARTLY ANSWERED: staking acts only on the signing wallet's funds, and a contract caller needs that wallet's on-chain approval (read in the chain source). Voting and IBC transfer were not checked.
