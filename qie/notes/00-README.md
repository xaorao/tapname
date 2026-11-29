# QIE notes: start here

What QIE is, what it lets us build, and where each fact came from. Written from QIE's own docs, SDK source, API specs and live calls to mainnet.

## One-paragraph summary

QIE is its own Layer 1 chain (mainnet chain ID 1990). It runs Ethereum smart contracts, so Solidity, Hardhat, Foundry, ethers, viem and MetaMask all work. Under the EVM it is a Cosmos SDK chain (an Evmos fork), which gives it staking, governance and IBC, and exposes those to Solidity through built-in contracts. Around the chain QIE ships a set of products: a naming and identity app (QIE ID, `yourname.qie`), a wallet, a stablecoin (QUSDC), a swap exchange (QIEDEX), a lending market (QIELend), price oracles, a Safe multisig, a bank-message gateway (ISO 20022) and a read-only AI connector (Wallet MCP). QIE now positions itself as "the identity and trust layer of Web3", with QIE ID as the lead product.

## Files

| File | What is in it |
| --- | --- |
| `01-capabilities.md` | The capability list: everything QIE lets us do, grouped by what we want to achieve. Read this first. |
| `02-chain-and-network.md` | The chain itself: IDs, RPCs, fees, speed, tokenomics, staking, governance, built-in contracts. |
| `03-building-blocks.md` | Each QIE product in turn: what it does, how to call it, exact addresses and code. |
| `04-cheatsheet.md` | Every address, endpoint and config snippet on one page. |
| `05-limits-and-reality.md` | What QIE does not do, where the docs disagree with the live chain, and how small the ecosystem is today. |
| `06-sources.md` | What was read, what was tested live, and what was not covered. |

## How to read the status labels

- **LIVE (tested)**: called on mainnet or the public API on 2026-11-26 and it answered as described.
- **LIVE (docs)**: QIE says it is live; not called by us.
- **PLANNED**: on QIE's roadmap, not usable today.
- **NOT VERIFIED**: stated somewhere but neither tested nor confirmed in source.

## Where the raw material is

- `../docs/` holds all 97 pages of docs.qie.digital (`llms-full.txt` is the single-file version).
- `../repos/` holds every repo from QIE's three GitHub orgs.
- `../site/` holds the main site, wallet site, hackathon site and API specs.
