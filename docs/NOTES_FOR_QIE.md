# Notes for the QIE team

Things we ran into while building on QIE, written down in case they help. Each was observed by us; how to see it again is given where it is short.

## Chain behaviour worth documenting

| What we saw | How we saw it | Why it matters to builders |
| --- | --- | --- |
| A transaction is charged at least half of its gas limit, whatever it uses. | A sponsored payment sent with a 3.76 million limit shows `gasUsed` 1,880,000 on mainnet (`0xe77fc81f…1fba`). | A sponsor pays for gas it never used. It cannot simply estimate instead: an ERC-4337 `handleOps` call succeeds even when the operation inside it runs out of gas, so the estimate is too low. We did not find this charging rule in the docs. |
| The node's gas estimate is too low for a QIEDEX swap. | `eth_estimateGas` for `swapETHForExactTokens` gave 135,230; sent with that limit it reverted on mainnet. With a 300,000 limit it succeeded (charged 150,000, half the limit). | Wallets and apps that trust the estimate will see swaps fail. |
| Receipts carry no usable `effectiveGasPrice`. | It is absent on testnet and zero on mainnet in `eth_getTransactionReceipt`. | Libraries that compute a transaction's cost from the receipt get nothing or zero. |
| The QIE/USD price feed is updated when the price moves, not on a clock. | Reading all 20,380 rounds of `0x3Bc6…3D17`: 141 gaps over 12 hours, 51 over a day, one of 294 hours. | A contract that refuses a "stale" price after a few hours will switch itself off regularly. A published maximum gap would let builders choose a safe limit. |
| The P-256 check at `0x100` returns empty for a bad signature and `1` for a good one. | `eth_call` with a valid and an invalid signature on three mainnet nodes. | An empty answer is easy to mistake for "not active". |

## Testnet

| What we saw | Why it matters |
| --- | --- |
| QIE Wallet 4.2.5 shows a testnet balance of 0 and disables Confirm for an address that holds test QIE. The testnet explorer has not indexed the address (`/api/v2/addresses/<addr>` returns `coin_balance: null` and no transactions), while every testnet RPC node returns the right balance. | Nobody can send from a new QIE Wallet address on testnet, so apps cannot be tested with the real wallet there. |
| QIE Wallet opens its approval screen with the toolbar popup. In an automated browser it shows the request only at `popup.html#/approvals`. | Worth a line in the integration guide for teams testing with Playwright. |
| Which testnet RPC addresses answer changes from day to day. On the day we deployed only `rpc4testnet` and `rpc5testnet` did; a day later one to five did and `rpc6testnet` did not. | An app that lists one address stops working. A status page, or a note to always configure several, would help. |
| A testnet node answers about ten requests at once and refuses the rest with a 503 that carries no cross-origin header. | In a browser it looks like a blocked request, not a busy node. |
| Testnet has no name registry, QUSDC, QIEDEX router or price feed. | Anything using QIE ID, QUSDC or the exchange can only be tested on mainnet or on a local copy of it. We wrote stand-ins (`contracts/src/testnet/StandIns.sol`). |
| The node's gas estimate was too low for a simple contract call that writes a string. | The transaction ran out of gas until we set the gas by hand. |

## Hackathon site

| What we saw | Why it matters |
| --- | --- |
| The submissions list answers without sign-in and includes each team's contact fields. | Entrants' contact details are public. |
| The track labels in the entry form are saved under shifted codes: "Consumer Apps & Social" is stored as `gaming`, "Commerce & Real World" as `social`. | Entries may be judged in a track they did not choose. |
| The FAQ, the terms page and the home page each give a different set of judging criteria. | Teams cannot tell which applies. |
| The Telegram link leads to a small channel whose only post asks visitors to verify a wallet. | It may not be the official group. |

## QIE Pass

The partner API's documentation sits behind partner sign-up. A public page describing the yes-or-no "is this wallet verified" call would let more products show a verified mark.
