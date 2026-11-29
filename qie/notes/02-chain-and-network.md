# The chain and the network

## What it is

- A standalone Layer 1, not a rollup. Gas is paid in QIE.
- Built on Cosmos SDK 0.50.9 with CometBFT 0.38 consensus and an EVM layer. The source (`repos/qieadmin/QIE-Blockchain`) is a fork of Evmos, with IBC v8.
- Proof of Stake with 28 active validators (QIE's figure).
- One private key controls two address forms: `0x…` for EVM use and `qie1…` for native Cosmos use.
- The older repo `repos/qie-blockchain/qi-chain` is the previous generation (a Polygon Edge fork). It is not the current chain.

## Networks

| | Mainnet | Testnet |
| --- | --- | --- |
| Chain ID | 1990 (`0x7c6`) | 1983 (`0x7bf`) |
| Cosmos chain ID | `qie_1990-1` | not stated |
| Currency | QIE, 18 decimals | test QIE, 18 decimals |
| RPC | `https://rpc1mainnet.qie.digital` through `rpc5mainnet` | `https://rpc4testnet.qie.digital`, `rpc5testnet` |
| Explorer | `https://mainnet.qie.digital` | `https://testnet.qie.digital` |
| Faucet | none | `https://www.qie.digital/faucet`, 2 test QIE per wallet per day |

Tested 2026-11-26: all five mainnet RPCs answered with chain ID 1990. On testnet only `rpc4` and `rpc5` answered; `rpc1`, `rpc2` and `rpc6` timed out and `rpc3` did not resolve. The docs recommend `rpc1testnet`, which was down.

Old chain IDs `5656` and `9731` still appear on some aggregator sites. They are dead. Use 1990.

Smallest unit on the Cosmos side is `aqie` (1 QIE = 10^18 aqie).

## Speed and cost

| Claim in the docs | What we measured |
| --- | --- |
| 1 to 2 second finality | Average block time over the last 100 blocks was 3.65 seconds |
| Up to 30,000 TPS | Not tested. Recent blocks are nearly empty. |
| Low fees | Gas price 1.125 gwei, base fee 1 gwei. A plain transfer costs about 0.000024 QIE. A real contract deploy cost about 0.003 QIE (QIE's own example). |

Finality is per block: once a block is in, it does not reorganise.

The block gas limit reads as 4,294,967,295, so contract size and call depth are the practical limits, not block gas.

## Fees and burn

- The fee model is EIP-1559 style: a base fee plus a priority tip.
- The base fee is burned. Burned amount = base fee x gas used.
- The docs say fees are split between validators and the burn but give no ratio.
- Total burned so far: 306 QIE (live figure). The burn is real but tiny at current usage.

## Tokenomics

- Max supply: 150,000,565 QIE. The live supply endpoint reports 150,000,000.
- 66,000,000 QIE is reserved for validator and delegator rewards, paid out over a very long period.
- Emission: 1,808 QIE per day, halving every 2 years.
- No ICO or private sale, per the docs.
- Market price at the time of reading: about $0.16.

## Staking

- Anyone can delegate QIE to a validator and earn a share of rewards after the validator's commission.
- Rewards are worked out every 24 hours.
- Unbonding takes 12 to 14 days per the docs.
- Slashing: 0.01% of stake and a 1 hour jail for downtime; 5% for double signing. Delegators share the loss.
- Running a validator needs 4 cores, 4 GB RAM, 200+ GB SSD (a full snapshot is about 206 GiB) and the `qied` binary.

## Governance

- Proposal deposit: 10,000 QIE (20,000 for expedited).
- Deposit period 48 hours, voting period 48 hours (24 hours expedited).
- Passes with 33.4% quorum and more than 50% yes. A 33.4% veto burns the deposit.
- Proposal types: parameter change, community pool spend, software upgrade, text.

## Built-in contracts (precompiles)

These are fixed addresses that let Solidity call the Cosmos side of the chain. Interfaces and ABIs are in `repos/qieadmin/QIE-Blockchain/precompiles/`.

| Address | Module | What a contract can do | Tested on mainnet |
| --- | --- | --- | --- |
| `0x0000000000000000000000000000000000000400` | Bech32 | Convert between `0x…` and `qie1…` addresses | Yes, returned a `qie1…` address |
| `0x0000000000000000000000000000000000000800` | Staking | Delegate, undelegate, redelegate, cancel unbonding, read validators and delegations, create or edit a validator | Yes, `validators` returned data |
| `0x0000000000000000000000000000000000000801` | Distribution | Claim rewards, withdraw delegator rewards, set withdraw address, fund the community pool, read reward totals | Yes, `delegationTotalRewards` answered |
| `0x0000000000000000000000000000000000000802` | ICS20 (IBC) | Send tokens over IBC, read denom traces | Yes, `denomTraces` answered (empty list) |
| `0x0000000000000000000000000000000000000803` | Vesting | Create and fund a clawback vesting account, claw back, read vesting balances | Yes, the contract answered with a module error for a non-vesting account |
| `0x0000000000000000000000000000000000000804` | Bank | Read native balances and total supply of registered tokens | Yes, returned balances and supply |
| `0x0000000000000000000000000000000000000805` | Governance | Vote, weighted vote, read votes, deposits and tallies | Yes, `getTallyResult` answered |
| `0x0000000000000000000000000000000000000100` | P-256 | Verify passkey-style (secp256r1) signatures. Input is 160 bytes: hash, r, s, x, y. | Yes. A freshly made valid signature returned 1; the same input with one byte changed returned empty. |

Only read calls were tested. State-changing calls (delegate, vote, IBC transfer) were not sent.

## Standard helper contracts that are missing

Checked at their usual addresses on mainnet; all returned no code:

- Multicall3 (`0xcA11…CA11`)
- Deterministic CREATE2 deployer (`0x4e59…956C`)
- Permit2 (`0x0000…8BA3`)
- ERC-4337 EntryPoint v0.6 and v0.7

If we need any of these we deploy our own. QIELend ships its own multicall ABI in the SDK.
