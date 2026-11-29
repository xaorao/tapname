# For judges

**Tapname: pay anyone by name, with your face.** No wallet app, no seed phrase, no gas.

**The one guarantee:** money sent to a name reaches its owner in the same transaction, and nobody, including us, can hold, freeze or redirect it.

Live on QIE mainnet at **https://tapname.vercel.app**. Source: **https://github.com/xaorao/tapname**. Film: **https://youtu.be/xEG3-Xf6NwI**. Slides: `docs/deck/tapname-deck.pdf`. Everything below ends in something you read from the chain yourself.

## Pick a path

| Time | What you do | What you should see |
| --- | --- | --- |
| 30 seconds | Open [/proof](https://tapname.vercel.app/proof) | Live numbers from the chain, nine contract links, and three attacks on the checkout tried as the page loads, each "refused" |
| 2 minutes | Open [/anish.qie](https://tapname.vercel.app/anish.qie), a real name whose owner never joined | A pay page for it, marked "real name", with the exact QIE amount before you approve |
| 3 minutes | Pay our demo page [/momo](https://tapname.vercel.app/momo) $1 with your face, using the trial money (steps below) | A numbered receipt and its transaction on the QIE explorer; no wallet, no exchange, nothing to fund |
| 10 minutes | Clone, `forge test`, `script/mutate.sh` | 125 tests pass; 76 of 76 removed safeguards are caught |

## Contracts on QIE mainnet (chain 1990)

All nine show as source-verified on the explorer.

| Contract | Address |
| --- | --- |
| Checkout | [`0xB61f4Bdd45853bbC91D8E1d20B3708385786275C`](https://mainnet.qie.digital/address/0xB61f4Bdd45853bbC91D8E1d20B3708385786275C) |
| Receipts | [`0x144057B2d1345ad99DC5AdCEdcF10d454B151347`](https://mainnet.qie.digital/address/0x144057B2d1345ad99DC5AdCEdcF10d454B151347) |
| Escrow | [`0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B`](https://mainnet.qie.digital/address/0xB2d2aFb83Db1c0a46571868B197a1d2a9a3E1e7B) |
| Campaigns | [`0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0`](https://mainnet.qie.digital/address/0xFad8A33634FfDb8EE87c3bFe25a550b5EB7A39b0) |
| Streams | [`0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94`](https://mainnet.qie.digital/address/0x9CEd556f9BFcc8b41fDe1F753e167d728D1a2D94) |
| Passkey account code | [`0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D`](https://mainnet.qie.digital/address/0xc5926f1069e7f821a2f5E4ccE1ac1C5D394d0B0D) |
| Account factory | [`0x6a7c19256C094eADbcE2740034e7f7BC3472f340`](https://mainnet.qie.digital/address/0x6a7c19256C094eADbcE2740034e7f7BC3472f340) |
| EntryPoint | [`0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f`](https://mainnet.qie.digital/address/0xc081b272f4A84dB7035F4D4e7D1C95dA48A8451f) |
| Gas sponsor | [`0xC03B21985AF9bDEc71324bAA118b9a57F659E906`](https://mainnet.qie.digital/address/0xC03B21985AF9bDEc71324bAA118b9a57F659E906) |

## 1. Pay with your face

1. Open https://tapname.vercel.app/momo on a phone or a laptop with a fingerprint reader.
2. Tap **$1**, then **Smile to pay**. Your device makes a passkey. That passkey is the owner of a new account on the chain: no extension, no seed phrase.
3. Your new account is empty, so the next screen offers **"Give me $1.10 to try it"**: press it and a small fund we set aside sends that much QIE to your account in a few seconds. Once per person and per connection a day, while the fund lasts (the screen shows how many are left). Or send QIE yourself from any wallet or exchange. You pay no gas at any point; we do.
4. Tap **Smile to pay** again. You land on a receipt with a link to the transaction.

If your browser has QIE Wallet, a **Pay with QIE Wallet** button appears on the same screen: one readable sentence to sign in, then one ordinary payment from your own wallet.

## 2. Read a receipt from the chain, not from our screen

Receipt 2 is the first payment made through the app on mainnet: a new passkey account paid a page, and our relayer paid the gas.

```bash
cast call 0x144057B2d1345ad99DC5AdCEdcF10d454B151347 \
  'get(uint256)((address,address,address,address,uint128,uint128,uint64,bytes32))' 2 \
  --rpc-url https://rpc1mainnet.qie.digital
```

In order: the contract that wrote it (the checkout), who paid, who was paid, the token (zero means QIE), the amount (5.93 QIE), our fee (0.0593 QIE, exactly 1%), the time, and what it was for. [Its transaction](https://mainnet.qie.digital/tx/0xe77fc81fafd5b084d1dc051488a91812df7071ebf0226d8154706fe987191fba).

## 3. Check that the checkout holds nothing and nobody owns it

```bash
cast balance 0xB61f4Bdd45853bbC91D8E1d20B3708385786275C --rpc-url https://rpc1mainnet.qie.digital                    # 0
cast call 0xB61f4Bdd45853bbC91D8E1d20B3708385786275C 'feeBps()(uint256)' --rpc-url https://rpc1mainnet.qie.digital   # 100, set once, immutable
cast call 0xB61f4Bdd45853bbC91D8E1d20B3708385786275C 'owner()(address)' --rpc-url https://rpc1mainnet.qie.digital    # reverts: there is no owner
```

## 4. Try to break it

Neither of these can move money; they are reads. Both must revert.

```bash
# send money straight into the checkout, to leave it sitting there: refused (OnlyRouter)
cast call 0xB61f4Bdd45853bbC91D8E1d20B3708385786275C --value 0.01ether --from 0x000000000000000000000000000000000000dEaD --rpc-url https://rpc1mainnet.qie.digital

# pay anish.qie but slip in another address to receive the money: refused (PayeeChanged)
cast call 0xB61f4Bdd45853bbC91D8E1d20B3708385786275C "payNative((string,address,bytes32,bytes32,address))" \
  "(anish,0x000000000000000000000000000000000000dEaD,0x0000000000000000000000000000000000000000000000000000000000000000,0x0000000000000000000000000000000000000000000000000000000000000000,0x0000000000000000000000000000000000000000)" \
  --value 0.01ether --from 0x000000000000000000000000000000000000dEaD --rpc-url https://rpc1mainnet.qie.digital
```

## 5. Run the tests

```bash
cd contracts && script/install-deps.sh
forge test          # 125 tests on a fork of QIE mainnet
script/mutate.sh    # removes each safeguard in turn; a test must fail for every one: 76 of 76
```

`THREAT_MODEL.md` lists each way money or trust could be lost and the test that defends it. Two independent reviews were done before deployment; what they found and what was changed is in `BUILD_LOG.md`.

## What uses QIE

| QIE piece | How it is used | State |
| --- | --- | --- |
| QIE ID (`.qie` names) | Any existing name is payable at once. The checkout takes the owner the payer was shown and reverts if the name moved. A page can only sit at a name its account owns. | Live |
| The P-256 check at `0x100` | Lets a passkey own an account directly, with no key held by any service. | Live |
| QIE price oracle | Every dollar figure, and the bound on every swap. | Live |
| QIE Wallet | A second way in: one readable message tied to this site, this chain, a one-time code and a two-minute life. | Built; tested with a stand-in wallet, not the real extension |
| QUSDC and QIEDEX | Pay in QUSDC, or pay in QIE swapped to QUSDC inside the same payment. A page can ask to be paid in dollars. | Live on mainnet: [swap payment](https://mainnet.qie.digital/tx/0x1a7dc3f07a39128c7f6310bc026c8bc1f53f4119a3672694eb07f1caedb8c1e4) (receipt 7), [QUSDC payment](https://mainnet.qie.digital/tx/0xbb8ed409568af30d653474ad3ab6195ee65e2f9eaca0502da1f76f08fc70710b) (receipt 8). Made through the contract; both are now offered in the app |
| QIE Pass | A "Verified person" mark from one yes-or-no call. | Built, switched off: needs partner keys |

## What is not proven

- No real users. Every payment on mainnet so far is one of our own tests.
- Every passkey test used Chromium's test passkey. We have not yet paid with a real phone's Face ID. The code was reviewed against the WebAuthn spec and Apple's, Google's and WebKit's documentation for real devices; what that found and what was changed is in `BUILD_LOG.md`.
- The real QIE Wallet extension was driven on testnet: connect, sign-in and claiming a page work; the payment reached the wallet but the wallet would not send it, because QIE's testnet explorer had not indexed the test address (details in `docs/NOTES_FOR_QIE.md`). Not tried on mainnet.
- On mainnet: plain payments, a QUSDC payment (receipt 8) and a payment swapped from QIE to QUSDC through QIEDEX (receipt 7). Escrow, campaigns and streams run the same verified code and pass on QIE testnet and on a local copy of mainnet, but have not been used on mainnet.
- The live app runs on one machine of ours behind that address, not on a hosting service. It restarts by itself if it stops; if it does not answer, that machine is off.
- No outside audit.
- The full list is at [/limits](https://tapname.vercel.app/limits) and in `TESTING.md`.

## Where to look

| File | What it holds |
| --- | --- |
| `README.md` | What it is and how to run it |
| `ARCHITECTURE.md` | Contracts, accounts, relayer, data |
| `THREAT_MODEL.md` | Each risk and its defence |
| `TESTING.md` | Every command, result and limit |
| `BUILD_LOG.md` | What was done, with evidence |
| `docs/NOTES_FOR_QIE.md` | Problems we met in QIE itself, for the QIE team |
